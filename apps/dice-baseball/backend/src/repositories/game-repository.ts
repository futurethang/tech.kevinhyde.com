import type { Game } from '../services/game-service.js';
import type { GameState } from '../services/game-engine.js';
import { getDataStore } from '../config.js';
import { getSupabase } from '../services/db.js';

export interface StoredMove {
  moveNumber: number;
  userId: string;
  inning: number;
  isTopOfInning: boolean;
  diceRolls: [number, number];
  outcome: string;
  description: string;
  runsScored: number;
  stateAfter: GameState;
}

/** Thrown when a game changed between read and write (another request won). */
export class GameConflictError extends Error {
  constructor(gameId: string) {
    super(`Game ${gameId} was modified concurrently`);
  }
}

export interface GameRepository {
  /** True if a waiting/active game already uses this join code. */
  hasJoinCode(joinCode: string): Promise<boolean>;
  /** Insert a new game; sets game.version. */
  create(game: Game): Promise<void>;
  /**
   * Write the game only if nobody else has since it was read (compares
   * game.version), then bump game.version. Throws GameConflictError otherwise.
   */
  update(game: Game): Promise<void>;
  getById(gameId: string): Promise<Game | null>;
  /** Only waiting/active games are reachable by join code. */
  getByJoinCode(joinCode: string): Promise<Game | null>;
  listActiveByUser(userId: string): Promise<Game[]>;
  appendMove(gameId: string, move: StoredMove): Promise<void>;
  /** Record that a participant is still on the game screen. Does not bump version. */
  touchPresence(gameId: string, side: 'home' | 'visitor', at: string): Promise<void>;
  clear(): Promise<void>;
}

const LIVE_STATUSES = ['waiting', 'active'];

export class InMemoryGameRepository implements GameRepository {
  private readonly games = new Map<string, Game>();
  private readonly presence = new Map<string, { home?: string; visitor?: string }>();
  private readonly gameMoves = new Map<string, StoredMove[]>();

  async hasJoinCode(joinCode: string): Promise<boolean> {
    return (await this.getByJoinCode(joinCode)) !== null;
  }

  async create(game: Game): Promise<void> {
    game.version = 1;
    this.games.set(game.id, structuredClone(game));
  }

  async update(game: Game): Promise<void> {
    const current = this.games.get(game.id);
    if (!current || current.version !== game.version) {
      throw new GameConflictError(game.id);
    }
    game.version = (game.version ?? 0) + 1;
    this.games.set(game.id, structuredClone(game));
  }

  async getById(gameId: string): Promise<Game | null> {
    const game = this.games.get(gameId);
    return game ? this.withPresence(structuredClone(game)) : null;
  }

  async getByJoinCode(joinCode: string): Promise<Game | null> {
    const code = joinCode.toUpperCase();
    for (const game of this.games.values()) {
      if (game.joinCode === code && LIVE_STATUSES.includes(game.status)) {
        return this.withPresence(structuredClone(game));
      }
    }
    return null;
  }

  async listActiveByUser(userId: string): Promise<Game[]> {
    return [...this.games.values()]
      .filter(
        (game) =>
          (game.homeUserId === userId || game.visitorUserId === userId) &&
          LIVE_STATUSES.includes(game.status)
      )
      .map((game) => this.withPresence(structuredClone(game)));
  }

  async appendMove(gameId: string, move: StoredMove): Promise<void> {
    const moves = this.gameMoves.get(gameId) || [];
    moves.push(move);
    this.gameMoves.set(gameId, moves);
  }

  async touchPresence(gameId: string, side: 'home' | 'visitor', at: string): Promise<void> {
    const entry = this.presence.get(gameId) || {};
    entry[side] = at;
    this.presence.set(gameId, entry);
  }

  async clear(): Promise<void> {
    this.games.clear();
    this.presence.clear();
    this.gameMoves.clear();
  }

  private withPresence(game: Game): Game {
    const entry = this.presence.get(game.id);
    game.homeLastSeenAt = entry?.home;
    game.visitorLastSeenAt = entry?.visitor;
    return game;
  }
}

interface GameRow {
  game_data: Game;
  version: number;
  home_last_seen: string | null;
  visitor_last_seen: string | null;
}

const GAME_COLUMNS = 'game_data, version, home_last_seen, visitor_last_seen';

function toGame(row: GameRow): Game {
  return {
    ...row.game_data,
    version: row.version,
    homeLastSeenAt: row.home_last_seen ?? undefined,
    visitorLastSeenAt: row.visitor_last_seen ?? undefined,
  };
}

/** Query columns kept alongside the full JSON snapshot in game_data. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidOrNull(id: string | null | undefined): string | null {
  return id && UUID.test(id) ? id : null;
}

function toColumns(game: Game) {
  // Presence and version live in their own columns, not in the snapshot
  const { version: _version, homeLastSeenAt: _home, visitorLastSeenAt: _visitor, ...snapshot } = game;
  const finished = game.status === 'completed' || game.status === 'abandoned';

  return {
    id: game.id,
    join_code: finished ? null : game.joinCode,
    status: game.status,
    tier: game.tier,
    home_user_id: game.homeUserId,
    home_team_id: game.homeTeamId,
    // The computer opponent has no user or team row; it lives in game_data
    visitor_user_id: uuidOrNull(game.visitorUserId),
    visitor_team_id: uuidOrNull(game.visitorTeamId),
    game_state: game.state ?? {},
    game_data: snapshot,
    winner_id: uuidOrNull(game.winnerId),
    final_score_visitor: finished ? game.state?.scores[0] ?? null : null,
    final_score_home: finished ? game.state?.scores[1] ?? null : null,
    started_at: game.startedAt ?? null,
    completed_at: game.completedAt ?? null,
    last_activity: new Date().toISOString(),
  };
}

export class SupabaseGameRepository implements GameRepository {
  async hasJoinCode(joinCode: string): Promise<boolean> {
    return (await this.getByJoinCode(joinCode)) !== null;
  }

  async create(game: Game): Promise<void> {
    const { error } = await getSupabase()
      .from('game_sessions')
      .insert({ ...toColumns(game), version: 1, created_at: game.createdAt });
    if (error) throw error;
    game.version = 1;
  }

  async update(game: Game): Promise<void> {
    const expected = game.version ?? 0;
    const { data, error } = await getSupabase()
      .from('game_sessions')
      .update({ ...toColumns(game), version: expected + 1 })
      .eq('id', game.id)
      .eq('version', expected)
      .select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new GameConflictError(game.id);
    game.version = expected + 1;
  }

  async getById(gameId: string): Promise<Game | null> {
    const { data, error } = await getSupabase()
      .from('game_sessions')
      .select(GAME_COLUMNS)
      .eq('id', gameId)
      .not('game_data', 'is', null)
      .maybeSingle();
    if (error) throw error;
    return data ? toGame(data as GameRow) : null;
  }

  async getByJoinCode(joinCode: string): Promise<Game | null> {
    const { data, error } = await getSupabase()
      .from('game_sessions')
      .select(GAME_COLUMNS)
      .eq('join_code', joinCode.toUpperCase())
      .in('status', LIVE_STATUSES)
      .not('game_data', 'is', null)
      .maybeSingle();
    if (error) throw error;
    return data ? toGame(data as GameRow) : null;
  }

  async listActiveByUser(userId: string): Promise<Game[]> {
    const { data, error } = await getSupabase()
      .from('game_sessions')
      .select(GAME_COLUMNS)
      .or(`home_user_id.eq.${userId},visitor_user_id.eq.${userId}`)
      .in('status', LIVE_STATUSES)
      .not('game_data', 'is', null)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data as GameRow[]).map(toGame);
  }

  async appendMove(gameId: string, move: StoredMove): Promise<void> {
    const { error } = await getSupabase().from('game_moves').insert({
      game_id: gameId,
      move_number: move.moveNumber,
      inning: move.inning,
      is_top_of_inning: move.isTopOfInning,
      player_id: move.userId,
      dice_roll: move.diceRolls,
      outcome: move.outcome,
      description: move.description,
      runs_scored: move.runsScored,
      state_after: move.stateAfter,
    });
    if (error) throw error;
  }

  async touchPresence(gameId: string, side: 'home' | 'visitor', at: string): Promise<void> {
    const column = side === 'home' ? 'home_last_seen' : 'visitor_last_seen';
    const { error } = await getSupabase()
      .from('game_sessions')
      .update({ [column]: at })
      .eq('id', gameId);
    if (error) throw error;
  }

  async clear(): Promise<void> {
    throw new Error('Refusing to clear games in Supabase');
  }
}

export const gameRepository: GameRepository =
  getDataStore() === 'supabase' ? new SupabaseGameRepository() : new InMemoryGameRepository();
