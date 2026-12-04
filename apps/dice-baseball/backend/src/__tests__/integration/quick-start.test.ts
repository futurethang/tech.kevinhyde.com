/**
 * The quick paths: build a team from a real club, then play the computer.
 * Runs on the in-memory store with the two fixture clubs (SEA, NYY).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server.js';
import * as gameService from '../../services/game-service.js';
import { clearUsers } from '../../routes/auth.js';
import { clearAllTeams } from '../../services/team-service.js';

const { app } = createApp();
let counter = 0;

async function register(): Promise<{ id: string; token: string }> {
  counter++;
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `quick-${counter}@players.dev`, username: `quick${counter}`, password: 'password123' });
  expect(res.status).toBe(201);
  return { id: res.body.user.id, token: res.body.token };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeEach(async () => {
  await gameService.clearAllGames();
  await clearAllTeams();
  await clearUsers();
});

describe('clubs', () => {
  it('lists the clubs and previews a lineup', async () => {
    const me = await register();
    const list = await request(app).get('/api/clubs').set(auth(me.token));
    expect(list.status).toBe(200);
    expect(list.body.clubs).toHaveLength(30);

    const lineup = await request(app).get('/api/clubs/SEA/lineup').set(auth(me.token));
    expect(lineup.status).toBe(200);
    expect(lineup.body.lineup).toHaveLength(10);
    expect(lineup.body.lineup[0]).toMatchObject({ battingOrder: 1, name: expect.any(String), line: expect.any(String) });
  });

  it('404s for an unknown club', async () => {
    const me = await register();
    const res = await request(app).get('/api/clubs/XYZ/lineup').set(auth(me.token));
    expect(res.status).toBe(404);
  });
});

describe('POST /api/teams/from-club', () => {
  it('creates a complete team named after the club', async () => {
    const me = await register();
    const res = await request(app).post('/api/teams/from-club').set(auth(me.token)).send({ clubId: 'sea' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Mariners');
    expect(res.body.rosterComplete).toBe(true);
    expect(res.body.roster).toHaveLength(10);
  });

  it('uses a custom name and rejects unknown clubs', async () => {
    const me = await register();
    const named = await request(app)
      .post('/api/teams/from-club')
      .set(auth(me.token))
      .send({ clubId: 'NYY', name: 'Bronx Dice' });
    expect(named.body.name).toBe('Bronx Dice');

    const bad = await request(app).post('/api/teams/from-club').set(auth(me.token)).send({ clubId: 'NOPE' });
    expect(bad.status).toBe(400);
  });
});

describe('games against the computer', () => {
  async function startCpuGame(seed?: string) {
    const me = await register();
    const team = await request(app).post('/api/teams/from-club').set(auth(me.token)).send({ clubId: 'SEA' });
    const game = await request(app)
      .post('/api/games/cpu')
      .set(auth(me.token))
      .send({ teamId: team.body.id, opponentClubId: 'NYY', simSeed: seed });
    expect(game.status).toBe(201);
    return { me, game: game.body };
  }

  it('starts immediately with the computer as the visitor', async () => {
    const { me, game } = await startCpuGame();
    expect(game).toMatchObject({
      status: 'active',
      opponent: 'cpu',
      homeUserId: me.id,
      visitorUserId: gameService.CPU_USER_ID,
      visitorTeam: { name: 'Yankees' },
    });
    expect(game.visitorTeam.roster[0].playerData.name).toEqual(expect.any(String));
  });

  it('lets the human roll for both sides through to a finished game', async () => {
    const { me, game } = await startCpuGame('cpu-seed');
    let current = game;
    let rolls = 0;
    while (current.status === 'active') {
      const res = await request(app).post(`/api/games/${game.id}/roll`).set(auth(me.token));
      expect(res.status).toBe(200);
      current = res.body.game;
      rolls++;
      expect(rolls).toBeLessThan(500);
    }
    expect(current.status).toBe('completed');
    expect([me.id, gameService.CPU_USER_ID]).toContain(current.winnerId);
  });

  it('keeps each lineup in its own batting order across half-innings', async () => {
    const { me, game } = await startCpuGame('order-seed');
    const roll = () => request(app).post(`/api/games/${game.id}/roll`).set(auth(me.token));

    // Play out the top of the first
    let res = await roll();
    while (res.body.game.state.isTopOfInning) res = await roll();
    const visitorBatters = res.body.game.state.lineupIndex[0];
    expect(visitorBatters).toBeGreaterThanOrEqual(3);

    // The home side leads off with its own No. 1 hitter, not where the visitors stopped
    const leadoff = game.homeTeam.roster.find((slot: { battingOrder: number | null }) => slot.battingOrder === 1);
    const first = await roll();
    expect(first.body.play.batter.mlbId).toBe(leadoff.mlbPlayerId);
    expect(first.body.game.state.lineupIndex).toEqual([visitorBatters, 1]);
  });

  it('cannot be joined by someone else', async () => {
    const { game } = await startCpuGame();
    const other = await register();
    const team = await request(app).post('/api/teams/from-club').set(auth(other.token)).send({ clubId: 'NYY' });
    const res = await request(app)
      .post('/api/games/join')
      .set(auth(other.token))
      .send({ joinCode: game.joinCode, teamId: team.body.id });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('game_already_started');
  });

  it('never forfeits the human for the idle computer', async () => {
    const { me, game } = await startCpuGame();
    const later = new Date(Date.now() + 10 * 60_000);
    const beat = await gameService.heartbeat(game.id, me.id, later);
    expect(beat).toMatchObject({ status: 'active', opponentIdleMs: null });
  });

  it('rejects an incomplete team', async () => {
    const me = await register();
    const team = await request(app).post('/api/teams').set(auth(me.token)).send({ name: 'Empty' });
    const res = await request(app).post('/api/games/cpu').set(auth(me.token)).send({ teamId: team.body.id });
    expect(res.status).toBe(400);
  });
});
