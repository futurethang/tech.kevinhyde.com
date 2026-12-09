/**
 * The manager's career end to end: a career game against the computer with
 * manager calls, points banked at the final out, and the front office.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server.js';
import * as gameService from '../../services/game-service.js';
import { clearUsers } from '../../routes/auth.js';
import { clearAllTeams } from '../../services/team-service.js';
import { clearCareers, configFor, newCareer, rankFor, recordGame, upgradeCost, LADDER } from '../../services/career.js';

// One listening server for the whole file: a game here is hundreds of requests
const app = createApp().app.listen(0);
afterAll(() => void app.close());
let counter = 0;

async function register(): Promise<{ id: string; token: string }> {
  counter++;
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `skipper-${counter}@players.dev`, username: `skipper${counter}`, password: 'password123' });
  expect(res.status).toBe(201);
  return { id: res.body.user.id, token: res.body.token };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function startCareerGame(token: string, seed = 'career-seed') {
  const team = await request(app).post('/api/teams/from-club').set(auth(token)).send({ clubId: 'SEA' });
  const game = await request(app)
    .post('/api/games/cpu')
    .set(auth(token))
    .send({ teamId: team.body.id, career: true, simSeed: seed });
  expect(game.status).toBe(201);
  return game.body;
}

beforeEach(async () => {
  await gameService.clearAllGames();
  await clearAllTeams();
  await clearUsers();
  await clearCareers();
});

describe('career rules', () => {
  it('starts a rookie at spring training with only the timing calls', () => {
    const config = configFor(newCareer(), true);
    expect(config).toMatchObject({ career: true, stageName: 'Spring Training', momentBudget: 6, level: 1 });
    expect(config.cpuTilt).toBeLessThan(0);
    expect(config.kinds).toEqual(['greenLight', 'moundVisit']);
  });

  it('teaches the other calls and toughens up the ladder', () => {
    const veteran = { ...newCareer(), gamesPlayed: 5, rung: 8, upgrades: { hitting: 2, pitching: 1, scouting: 3, bench: 2 } };
    const config = configFor(veteran, true);
    expect(config.kinds).toContain('shift');
    expect(config.cpuTilt).toBeGreaterThan(0);
    expect(config).toMatchObject({ momentBudget: 8, ease: 3, level: 5 });
    expect(config.battingTilt).toBeCloseTo(0.03);
    expect(configFor(veteran, false)).toMatchObject({ career: false, cpuTilt: 0, stageName: 'Exhibition' });
  });

  it('ranks managers by lifetime points', () => {
    expect(rankFor(0)).toMatchObject({ level: 1, title: 'Rookie Skipper', next: 600 });
    expect(rankFor(700).level).toBe(2);
    expect(rankFor(1_000_000).next).toBeNull();
  });

  it('promotes on a career win and hangs a pennant after the last stage', async () => {
    const report = await recordGame('u1', { points: 500, won: true, counts: true });
    expect(report).toMatchObject({ promoted: true, pennant: false, nextStageName: LADDER[1].name });

    const loss = await recordGame('u1', { points: 100, won: false, counts: true });
    expect(loss.promoted).toBe(false);

    for (let i = 1; i < LADDER.length - 1; i++) await recordGame('u1', { points: 0, won: true, counts: true });
    const final = await recordGame('u1', { points: 0, won: true, counts: true });
    expect(final).toMatchObject({ pennant: true, nextStageName: LADDER[0].name });
  });

  it('does not move the ladder for exhibitions', async () => {
    const report = await recordGame('u2', { points: 200, won: true, counts: false });
    expect(report).toMatchObject({ promoted: false, nextStageName: null });
  });
});

describe('GET /api/career', () => {
  it('shows a fresh career, the ladder and the front office', async () => {
    const me = await register();
    const res = await request(app).get('/api/career').set(auth(me.token));
    expect(res.status).toBe(200);
    expect(res.body.career).toMatchObject({ points: 0, rung: 0, season: 1 });
    expect(res.body.rank.title).toBe('Rookie Skipper');
    expect(res.body.ladder).toHaveLength(9);
    expect(res.body.ladder[0].status).toBe('next');
    expect(res.body.ladder[1].status).toBe('locked');
    expect(res.body.upgrades.map((u: { key: string }) => u.key)).toEqual(['hitting', 'pitching', 'scouting', 'bench']);
    expect(res.body.upgrades[0]).toMatchObject({ level: 0, cost: upgradeCost(0) });
  });

  it('requires a login', async () => {
    expect((await request(app).get('/api/career')).status).toBe(401);
  });
});

describe('POST /api/career/upgrades/:key', () => {
  it('spends points on a level', async () => {
    const me = await register();
    await recordGame(me.id, { points: 700, won: true, counts: false });
    const res = await request(app).post('/api/career/upgrades/hitting').set(auth(me.token));
    expect(res.status).toBe(200);
    expect(res.body.career.points).toBe(300);
    expect(res.body.upgrades[0]).toMatchObject({ level: 1, cost: upgradeCost(1) });
  });

  it('refuses when short of points or the upgrade is unknown', async () => {
    const me = await register();
    const broke = await request(app).post('/api/career/upgrades/hitting').set(auth(me.token));
    expect(broke.status).toBe(400);
    expect(broke.body.error).toBe('not_enough_points');
    expect((await request(app).post('/api/career/upgrades/jetpack').set(auth(me.token))).status).toBe(404);
  });
});

describe('a career game', () => {
  it('carries the manager rules of the stage', async () => {
    const me = await register();
    const game = await startCareerGame(me.token);
    expect(game.manager.config).toMatchObject({ career: true, stageName: 'Spring Training' });
    expect(game.manager.points).toBe(0);
    expect(game.manager.pending).toBeNull();
  });

  it('offers calls, takes the answers and banks the game at the final out', async () => {
    const me = await register();
    const game = await startCareerGame(me.token);

    let current = game;
    let offered = 0;
    let lastPlay;
    for (let turn = 0; turn < 400 && current.status === 'active'; turn++) {
      const pending = current.manager.pending;
      if (pending) {
        offered++;
        expect(pending.id).toBe(current.simulation.turnIndex);
        expect(pending.side).toBe(current.state.isTopOfInning ? 'fielding' : 'batting');
      }
      const res = await request(app)
        .post(`/api/games/${game.id}/roll`)
        .set(auth(me.token))
        .send(pending ? { call: { id: pending.id, grade: 'perfect' } } : {});
      expect(res.status).toBe(200);
      if (pending) {
        expect(res.body.play.manager.call).toEqual({ kind: pending.kind, grade: 'perfect' });
        expect(res.body.play.manager.events[0]).toMatchObject({ label: 'Perfect call', points: 60 });
      }
      current = res.body.game;
      lastPlay = res.body.play;
    }

    expect(current.status).toBe('completed');
    expect(offered).toBeGreaterThan(0);
    expect(offered).toBeLessThanOrEqual(6);
    expect(current.manager.calls.perfect).toBe(offered);
    expect(current.manager.points).toBe(lastPlay.manager.points);
    expect(current.manager.points).toBeGreaterThan(0);

    const won = current.winnerId === me.id;
    expect(current.manager.report).toMatchObject({ won, total: current.manager.points, promoted: won });

    const career = await request(app).get('/api/career').set(auth(me.token));
    expect(career.body.career).toMatchObject({
      points: current.manager.points,
      gamesPlayed: 1,
      rung: won ? 1 : 0,
      wins: won ? 1 : 0,
    });
  });

  it('ignores a call for the wrong moment or with a bad grade', async () => {
    const me = await register();
    const game = await startCareerGame(me.token);
    const res = await request(app)
      .post(`/api/games/${game.id}/roll`)
      .set(auth(me.token))
      .send({ call: { id: 99, grade: 'perfect' } });
    expect(res.status).toBe(200);
    expect(res.body.play.manager.call).toBeUndefined();

    const bad = await request(app)
      .post(`/api/games/${game.id}/roll`)
      .set(auth(me.token))
      .send({ call: { id: 1, grade: 'legendary' } });
    expect(bad.status).toBe(200);
  });

  it('counts a forfeit as a loss with no points', async () => {
    const me = await register();
    const game = await startCareerGame(me.token);
    const res = await request(app).post(`/api/games/${game.id}/forfeit`).set(auth(me.token));
    expect(res.status).toBe(200);
    const career = await request(app).get('/api/career').set(auth(me.token));
    expect(career.body.career).toMatchObject({ losses: 1, points: 0, rung: 0 });
  });

  it('plays exhibitions without moving the ladder', async () => {
    const me = await register();
    const team = await request(app).post('/api/teams/from-club').set(auth(me.token)).send({ clubId: 'SEA' });
    const game = await request(app).post('/api/games/cpu').set(auth(me.token)).send({ teamId: team.body.id, opponentClubId: 'NYY' });
    expect(game.body.manager.config).toMatchObject({ career: false, stageName: 'Exhibition', cpuTilt: 0 });
  });
});
