/**
 * End-to-end game flow over REST with the real game service and in-memory
 * repositories (replaces the Socket.IO event tests).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server.js';
import * as gameService from '../../services/game-service.js';
import { clearUsers } from '../../routes/auth.js';
import { clearAllTeams } from '../../services/team-service.js';
import { gameRepository, GameConflictError } from '../../repositories/game-repository.js';

const { app } = createApp();

interface Player {
  id: string;
  token: string;
  teamId: string;
}

let counter = 0;

async function registerPlayer(label: string): Promise<Player> {
  counter++;
  // test+example.com addresses get two complete default teams
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `test-${label}-${counter}@example.com`, username: `${label}${counter}`, password: 'password123' });
  expect(res.status).toBe(201);

  const teams = await request(app).get('/api/teams').set('Authorization', `Bearer ${res.body.token}`);
  const team = teams.body.teams.find((t: { rosterComplete: boolean }) => t.rosterComplete);
  expect(team).toBeDefined();

  return { id: res.body.user.id, token: res.body.token, teamId: team.id };
}

async function startGame(simMode?: 'deterministic') {
  const home = await registerPlayer('home');
  const visitor = await registerPlayer('visitor');

  const created = await request(app)
    .post('/api/games')
    .set('Authorization', `Bearer ${home.token}`)
    .send({ teamId: home.teamId, simMode, simSeed: simMode ? 'flow-seed' : undefined });
  expect(created.status).toBe(201);

  const joined = await request(app)
    .post('/api/games/join')
    .set('Authorization', `Bearer ${visitor.token}`)
    .send({ joinCode: created.body.joinCode, teamId: visitor.teamId });
  expect(joined.status).toBe(200);
  expect(joined.body.status).toBe('active');

  return { home, visitor, gameId: created.body.id as string, joinCode: created.body.joinCode as string };
}

function roll(gameId: string, player: Player) {
  return request(app).post(`/api/games/${gameId}/roll`).set('Authorization', `Bearer ${player.token}`);
}

beforeEach(async () => {
  await gameService.clearAllGames();
  await clearAllTeams();
  await clearUsers();
});

describe('POST /api/games/:id/roll', () => {
  it('lets the visitor bat first and rejects the home player', async () => {
    const { home, visitor, gameId } = await startGame();

    const early = await roll(gameId, home);
    expect(early.status).toBe(409);
    expect(early.body.error).toBe('not_your_turn');

    const res = await roll(gameId, visitor);
    expect(res.status).toBe(200);
    expect(res.body.play.moveNumber).toBe(1);
    expect(res.body.play.diceRolls).toHaveLength(2);
    expect(res.body.game.recentPlays).toHaveLength(1);
    expect(res.body.game.version).toBe(3); // created, joined, rolled
  });

  it('returns 404 for unknown games and 403 for non-participants', async () => {
    const { gameId } = await startGame();
    const stranger = await registerPlayer('stranger');

    expect((await roll('00000000-0000-0000-0000-000000000000', stranger)).status).toBe(404);
    expect((await roll(gameId, stranger)).status).toBe(403);
  });

  it('rejects a write based on a stale read', async () => {
    const { gameId } = await startGame();

    const first = (await gameRepository.getById(gameId))!;
    const second = (await gameRepository.getById(gameId))!;

    await gameRepository.update(first);
    await expect(gameRepository.update(second)).rejects.toBeInstanceOf(GameConflictError);
  });

  it('answers 409 when another request changed the game mid-roll', async () => {
    const { visitor, gameId } = await startGame();
    const spy = vi.spyOn(gameRepository, 'update').mockRejectedValueOnce(new GameConflictError(gameId));

    const res = await roll(gameId, visitor);
    spy.mockRestore();

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('conflict');
    expect((await gameService.getGameById(gameId))?.simulation?.turnIndex).toBe(0);
  });

  it('plays a deterministic game to completion', async () => {
    const { home, visitor, gameId } = await startGame('deterministic');

    let game = (await gameService.getGameById(gameId))!;
    let turns = 0;
    while (game.status === 'active' && turns < 600) {
      const batter = game.state!.isTopOfInning ? visitor : home;
      const res = await roll(gameId, batter);
      expect(res.status).toBe(200);
      game = res.body.game;
      turns++;
    }

    expect(game.status).toBe('completed');
    expect(game.endReason).toBe('completed');
    expect([home.id, visitor.id]).toContain(game.winnerId);
    expect(game.recentPlays!.length).toBeLessThanOrEqual(20);
    expect(game.recentPlays!.at(-1)!.moveNumber).toBe(turns);

    const after = await roll(gameId, visitor);
    expect(after.status).toBe(400);
    expect(after.body.error).toBe('game_not_active');
  });
});

describe('POST /api/games/:id/forfeit', () => {
  it('ends the game for the opponent and frees the join code', async () => {
    const { home, visitor, gameId, joinCode } = await startGame();

    const res = await request(app)
      .post(`/api/games/${gameId}/forfeit`)
      .set('Authorization', `Bearer ${visitor.token}`);
    expect(res.status).toBe(200);
    expect(res.body.winnerId).toBe(home.id);

    const game = await gameService.getGameById(gameId);
    expect(game?.status).toBe('completed');
    expect(game?.endReason).toBe('forfeit');
    expect(await gameService.getGameByJoinCode(joinCode)).toBeNull();
  });
});

describe('heartbeat', () => {
  it('reports how long the opponent has been idle', async () => {
    const { home, gameId } = await startGame();

    const res = await request(app)
      .post(`/api/games/${gameId}/heartbeat`)
      .set('Authorization', `Bearer ${home.token}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('active');
    expect(res.body.timeoutMs).toBe(gameService.DISCONNECT_TIMEOUT_MS);
    expect(res.body.opponentIdleMs).toBeGreaterThanOrEqual(0);
  });

  it('keeps the game going while both players check in', async () => {
    const { home, visitor, gameId } = await startGame();
    const start = Date.now();

    await gameService.heartbeat(gameId, visitor.id, new Date(start + 50_000));
    const result = await gameService.heartbeat(gameId, home.id, new Date(start + 100_000));

    expect(result.status).toBe('active');
    expect(result.opponentIdleMs).toBe(50_000);
  });

  it('forfeits an opponent who stops checking in', async () => {
    const { home, visitor, gameId } = await startGame();
    const later = new Date(Date.now() + gameService.DISCONNECT_TIMEOUT_MS + 5_000);

    const result = await gameService.heartbeat(gameId, home.id, later);
    expect(result.status).toBe('completed');

    const game = await gameService.getGameById(gameId);
    expect(game?.winnerId).toBe(home.id);
    expect(game?.loserId).toBe(visitor.id);
    expect(game?.endReason).toBe('disconnect_timeout');
  });

  it('rejects non-participants', async () => {
    const { gameId } = await startGame();
    const stranger = await registerPlayer('stranger');

    const res = await request(app)
      .post(`/api/games/${gameId}/heartbeat`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/games/join', () => {
  it('rejects a second visitor once the game has started', async () => {
    const { gameId, joinCode } = await startGame();
    const late = await registerPlayer('late');

    const res = await request(app)
      .post('/api/games/join')
      .set('Authorization', `Bearer ${late.token}`)
      .send({ joinCode, teamId: late.teamId });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('game_already_started');
    expect((await gameService.getGameById(gameId))?.visitorUserId).not.toBe(late.id);
  });
});
