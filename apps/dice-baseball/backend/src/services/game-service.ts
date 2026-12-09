/**
 * Game Service - Dice Baseball V2
 * Handles game session management: creation, joining, state persistence
 *
 * Phase 5: Game Session Management
 */

import { resolveAtBat, advanceRunners, handleInningLogic, generateDescription } from './game-engine.js';
import type { GameState, BatterStats, PitcherStats, OutcomeType, TeamStats, GameContext } from './game-engine.js';
import * as teamService from './team-service.js';
import { getPlayerById, withPitchingRates } from './mlb-sync.js';
import { randomUUID } from 'crypto';
import { gameRepository, GameConflictError } from '../repositories/game-repository.js';
import { createSeededRng, normalizeSeed } from './simulation-rng.js';
import { notifyGameUpdated } from './realtime.js';
import { type GameTier, type TierProfile, TIER_PROFILES } from '../../../contracts/tier.js';
import { type Club, getClubLineup, lineupToRoster } from './clubs.js';
import {
  bank,
  createManagerState,
  isGrade,
  nextMoment,
  scorePlay,
  scoreResult,
  tiltFor,
  type Grade,
  type ManagerConfig,
  type ManagerState,
  type MomentKind,
  type PointEvent,
} from './manager.js';
import { configFor, newCareer, recordGame } from './career.js';

/** A player who stops sending heartbeats for this long forfeits. */
export const DISCONNECT_TIMEOUT_MS = 60_000;

/** Stands in for the opponent's user id in games against the computer. */
export const CPU_USER_ID = 'cpu';
/** Plays kept on the game so a refetching client can replay what it missed. */
const RECENT_PLAYS_LIMIT = 20;

export class GameError extends Error {
  constructor(
    public readonly code: 'not_found' | 'forbidden' | 'not_your_turn' | 'game_not_active' | 'conflict',
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

// ============================================
// TYPES
// ============================================

export interface Game {
  id: string;
  joinCode: string;
  tier: GameTier;
  rules: TierProfile;
  homeTeamId: string;
  homeUserId: string;
  visitorTeamId: string | null;
  visitorUserId: string | null;
  status: 'waiting' | 'active' | 'completed' | 'abandoned';
  state?: GameState;
  homeTeam?: TeamWithRoster;
  visitorTeam?: TeamWithRoster;
  createdAt: string;
  completedAt?: string;
  winnerId?: string;
  loserId?: string;
  endReason?: GameEndReason;
  startedAt?: string;
  simulation?: GameSimulation;
  recentPlays?: PlayRecord[];
  /** Optimistic-concurrency version, managed by the repository. */
  version?: number;
  homeLastSeenAt?: string;
  visitorLastSeenAt?: string;
  /** 'cpu' when the visitor is the computer; the human plays both sides' rolls */
  opponent?: 'human' | 'cpu';
  /** Manager calls and points; only in games against the computer. */
  manager?: ManagerState;
}

export type GameEndReason = 'completed' | 'forfeit' | 'disconnect_timeout';

export interface TeamWithRoster {
  id: string;
  name: string;
  userId: string;
  roster: RosterSlot[];
  battingOrder: number[];
}

export interface RosterSlot {
  position: string;
  mlbPlayerId: number;
  battingOrder: number | null;
  playerData?: {
    name: string;
    battingStats?: BatterStats;
    pitchingStats?: PitcherStats;
  };
}

export interface MoveInput {
  diceRolls: [number, number];
  /** Share of the at-bat tilted toward the batter (negative: the pitcher). */
  tilt?: number;
}

/** A manager call sent with a roll: which moment it answers and how it went. */
export interface CallInput {
  id: number;
  grade: Grade;
}

export interface PlayManager {
  call?: { kind: MomentKind; grade: Grade };
  events: PointEvent[];
  /** Game total after this play. */
  points: number;
}

export interface SimulationConfigInput {
  mode?: 'default' | 'deterministic';
  seed?: string;
}

export interface SimulationSnapshot {
  mode: 'default' | 'deterministic';
  seed?: string;
  turnIndex: number;
}

export interface GameSimulation extends SimulationSnapshot {
  rngState?: number;
}

export interface MoveResult {
  diceRolls: [number, number];
  outcome: OutcomeType;
  runsScored: number;
  outsRecorded: number;
  description: string;
  playContext: {
    inning: number;
    isTopOfInning: boolean;
  };
  batter: { mlbId: number; name: string };
  batterStats: {
    avg: number;
    ops: number;
  };
  pitcher: { mlbId: number; name: string };
  pitcherStats: {
    era: number;
    whip: number;
    kPer9: number;
  };
  newState: GameState;
  sim: SimulationSnapshot;
}

export interface PlayRecord extends MoveResult {
  moveNumber: number;
  manager?: PlayManager;
}

export interface GameEndResult {
  winnerId: string;
  loserId: string;
  finalScore?: [number, number];
  reason?: GameEndReason;
}

export interface TurnResult {
  play: PlayRecord;
  game: Game;
}

export interface HeartbeatResult {
  status: Game['status'];
  version: number;
  opponentIdleMs: number | null;
  timeoutMs: number;
}

function toPitcherStats(stats: Parameters<typeof withPitchingRates>[0]): PitcherStats {
  const rated = withPitchingRates(stats);
  return {
    era: rated.era ?? 0,
    whip: rated.whip ?? 0,
    kPer9: rated.kPer9 ?? 0,
    bbPer9: rated.bbPer9 ?? 0,
    hrPer9: rated.hrPer9 ?? 0,
  };
}

/** Attach each player's stats to the roster, snapshotted for the game. */
async function hydrateRoster(slots: RosterSlot[]): Promise<RosterSlot[]> {
  return Promise.all(
    slots.map(async (slot) => {
      const player = await getPlayerById(slot.mlbPlayerId);
      return {
        position: slot.position,
        mlbPlayerId: slot.mlbPlayerId,
        battingOrder: slot.battingOrder,
        playerData: player
          ? {
              name: player.fullName,
              battingStats: player.battingStats
                ? {
                    avg: player.battingStats.avg,
                    obp: player.battingStats.obp,
                    slg: player.battingStats.slg,
                    ops: player.battingStats.ops,
                    bb: player.battingStats.walks,
                    so: player.battingStats.strikeouts,
                    ab: player.battingStats.atBats,
                  }
                : undefined,
              pitchingStats: player.pitchingStats ? toPitcherStats(player.pitchingStats) : undefined,
            }
          : undefined,
      };
    })
  );
}

function battingOrderOf(roster: RosterSlot[]): number[] {
  return roster
    .filter((slot) => slot.position !== 'SP' && slot.battingOrder != null)
    .sort((a, b) => (a.battingOrder ?? 0) - (b.battingOrder ?? 0))
    .map((slot) => slot.mlbPlayerId);
}

async function hydrateTeamForGame(teamId: string): Promise<TeamWithRoster> {
  const team = await teamService.getTeamById(teamId);
  if (!team) {
    throw new Error('Team not found');
  }

  const roster = await hydrateRoster(team.roster || []);
  return { id: team.id, name: team.name, userId: team.userId, roster, battingOrder: battingOrderOf(roster) };
}

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Generate a unique join code (6 characters, alphanumeric)
 */
function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed confusing chars (0, O, I, 1)
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}


/**
 * Create initial game state
 */
function emptyTeamStats(): TeamStats {
  return { hits: 0, homeRuns: 0, strikeouts: 0, walks: 0 };
}

function createInitialState(): GameState {
  return {
    inning: 1,
    isTopOfInning: true,
    outs: 0,
    scores: [0, 0],
    bases: [false, false, false],
    currentBatterIndex: 0,
    lineupIndex: [0, 0],
    inningScores: [[0, 0]],
    teamStats: [emptyTeamStats(), emptyTeamStats()],
  };
}

function createSimulationConfig(input?: SimulationConfigInput): GameSimulation {
  const requestedMode = input?.mode || process.env.GAME_SIM_MODE || 'default';
  const mode: 'default' | 'deterministic' =
    requestedMode === 'deterministic' ? 'deterministic' : 'default';

  if (mode !== 'deterministic') {
    return { mode: 'default', turnIndex: 0 };
  }

  const seed = input?.seed || process.env.GAME_SIM_SEED || `seed-${Date.now()}`;
  const rngState = normalizeSeed(seed);
  return { mode: 'deterministic', seed, rngState, turnIndex: 0 };
}

function nextRandom(game: Game): number {
  if (game.simulation?.mode !== 'deterministic' || !game.simulation.rngState) {
    return Math.random();
  }

  const rng = createSeededRng(game.simulation.rngState);
  const value = rng.next();
  game.simulation.rngState = rng.currentState();
  return value;
}

function simulationSnapshot(game: Game): SimulationSnapshot {
  const simulation = game.simulation;
  if (!simulation) {
    return { mode: 'default', turnIndex: 0 };
  }

  return {
    mode: simulation.mode,
    seed: simulation.seed,
    turnIndex: simulation.turnIndex,
  };
}

// ============================================
// SERVICE FUNCTIONS
// ============================================

/**
 * Create a new game session
 */
export async function createGame(
  userId: string,
  teamId: string,
  simInput?: SimulationConfigInput,
  tier: GameTier = 'arcade'
): Promise<Game> {
  const gameId = randomUUID();
  let joinCode = generateJoinCode();

  // Ensure unique join code
  while (await gameRepository.hasJoinCode(joinCode)) {
    joinCode = generateJoinCode();
  }

  const rules = TIER_PROFILES[tier];

  const game: Game = {
    id: gameId,
    joinCode,
    tier,
    rules,
    homeTeamId: teamId,
    homeUserId: userId,
    visitorTeamId: null,
    visitorUserId: null,
    status: 'waiting',
    state: createInitialState(),
    homeTeam: await hydrateTeamForGame(teamId),
    createdAt: new Date().toISOString(),
    simulation: createSimulationConfig(simInput),
    recentPlays: [],
  };

  await gameRepository.create(game);

  return game;
}

/**
 * Start a game against the computer. The computer fields a real club and bats
 * first (visitor); the human starts right away, no join code needed.
 */
export async function createCpuGame(
  userId: string,
  teamId: string,
  club: Club,
  tier: GameTier = 'arcade',
  simInput?: SimulationConfigInput,
  managerConfig: ManagerConfig = configFor(newCareer(), false)
): Promise<Game> {
  const lineup = await getClubLineup(club);
  if (!lineup) {
    throw new GameError('not_found', `The ${club.nickname} can't field a team right now`, 404);
  }
  const roster = await hydrateRoster(lineupToRoster(lineup));
  const now = new Date().toISOString();

  let joinCode = generateJoinCode();
  while (await gameRepository.hasJoinCode(joinCode)) {
    joinCode = generateJoinCode();
  }

  const game: Game = {
    id: randomUUID(),
    joinCode,
    tier,
    rules: TIER_PROFILES[tier],
    opponent: 'cpu',
    homeTeamId: teamId,
    homeUserId: userId,
    visitorTeamId: `cpu:${club.id}`,
    visitorUserId: CPU_USER_ID,
    status: 'active',
    state: createInitialState(),
    homeTeam: await hydrateTeamForGame(teamId),
    visitorTeam: {
      id: `cpu:${club.id}`,
      name: club.nickname,
      userId: CPU_USER_ID,
      roster,
      battingOrder: battingOrderOf(roster),
    },
    createdAt: now,
    startedAt: now,
    simulation: createSimulationConfig(simInput),
    recentPlays: [],
    manager: createManagerState(managerConfig),
  };

  await gameRepository.create(game);
  return game;
}

/**
 * Join an existing game
 */
export async function joinGame(gameId: string, userId: string, teamId: string): Promise<Game> {
  const game = await gameRepository.getById(gameId);
  if (!game) {
    throw new Error('Game not found');
  }

  // Update game with visitor info
  game.visitorTeamId = teamId;
  game.visitorUserId = userId;
  game.status = 'active';
  game.startedAt = new Date().toISOString();
  game.visitorTeam = await hydrateTeamForGame(teamId);
  if (!game.homeTeam) {
    game.homeTeam = await hydrateTeamForGame(game.homeTeamId);
  }

  // A concurrent join loses here and gets a conflict instead of overwriting
  await saveOrConflict(game);
  await notifyGameUpdated(game.id, game.version!);

  console.log(`🎮 Game ${gameId} activated: ${game.homeUserId} vs ${game.visitorUserId}`);
  return game;
}

/**
 * Get game by ID
 */
export async function getGameById(gameId: string): Promise<Game | null> {
  return gameRepository.getById(gameId);
}

/**
 * Get game by join code
 */
export async function getGameByJoinCode(joinCode: string): Promise<Game | null> {
  return gameRepository.getByJoinCode(joinCode);
}

/**
 * Get all active/waiting games for a user
 */
export async function getUserActiveGames(userId: string): Promise<Game[]> {
  return gameRepository.listActiveByUser(userId);
}

/**
 * Apply one at-bat to the game in memory. The caller persists the result.
 */
async function applyMove(game: Game, input: MoveInput): Promise<MoveResult> {
  if (!game.state) {
    throw new GameError('game_not_active', 'Game has no state', 400);
  }

  const state = game.state;
  const playContext = {
    inning: state.inning,
    isTopOfInning: state.isTopOfInning,
  };

  // Determine current batter and pitcher based on inning half
  // Top of inning: visitor batting, home pitching
  // Bottom of inning: home batting, visitor pitching
  const battingTeam = state.isTopOfInning ? game.visitorTeam : game.homeTeam;
  const pitchingTeam = state.isTopOfInning ? game.homeTeam : game.visitorTeam;

  // Get current batter from batting order
  const side = state.isTopOfInning ? 0 : 1;
  const batterIndex = (state.lineupIndex ? state.lineupIndex[side] : state.currentBatterIndex) % 9;
  const batter = battingTeam?.roster.find((r) => r.battingOrder === batterIndex + 1);
  const pitcher = pitchingTeam?.roster.find((r) => r.position === 'SP');

  const fallbackBatterData =
    !batter?.playerData && batter?.mlbPlayerId ? await getPlayerById(batter.mlbPlayerId) : null;
  const fallbackPitcherData =
    !pitcher?.playerData && pitcher?.mlbPlayerId ? await getPlayerById(pitcher.mlbPlayerId) : null;

  // Default stats if player data not loaded
  const batterStats: BatterStats = batter?.playerData?.battingStats
    || (fallbackBatterData?.battingStats
      ? {
          avg: fallbackBatterData.battingStats.avg,
          obp: fallbackBatterData.battingStats.obp,
          slg: fallbackBatterData.battingStats.slg,
          ops: fallbackBatterData.battingStats.ops,
          bb: fallbackBatterData.battingStats.walks,
          so: fallbackBatterData.battingStats.strikeouts,
          ab: fallbackBatterData.battingStats.atBats,
        }
      : undefined)
    || {
      avg: 0.250,
      obp: 0.320,
      slg: 0.400,
      ops: 0.720,
      bb: 50,
      so: 100,
      ab: 500,
    };

  const pitcherStats: PitcherStats = pitcher?.playerData?.pitchingStats
    || (fallbackPitcherData?.pitchingStats
      ? {
          era: fallbackPitcherData.pitchingStats.era,
          whip: fallbackPitcherData.pitchingStats.whip,
          kPer9: fallbackPitcherData.pitchingStats.kPer9,
          bbPer9: fallbackPitcherData.pitchingStats.bbPer9,
          hrPer9: fallbackPitcherData.pitchingStats.hrPer9,
        }
      : undefined)
    || {
      era: 4.0,
      whip: 1.3,
      kPer9: 8.5,
      bbPer9: 3.0,
      hrPer9: 1.2,
    };

  // Build game context for tier-specific modifiers
  const gameContext: GameContext = {
    pitcherAtBatCount: state.currentBatterIndex, // rough proxy: total at-bats faced
    outs: state.outs,
    runners: state.bases,
  };

  // Resolve the at-bat (passes rules for tier-gated modifiers)
  const outcome = resolveAtBat(batterStats, pitcherStats, input.diceRolls, nextRandom(game), game.rules, gameContext, input.tilt ?? 0);

  // Advance runners
  const baseState = { bases: state.bases, outs: state.outs };
  const { newBases, runsScored } = advanceRunners(baseState, outcome);

  // Calculate outs recorded
  const outsRecorded = ['strikeout', 'groundOut', 'flyOut'].includes(outcome) ? 1 : 0;

  // Update state
  const newState: GameState = {
    ...state,
    bases: newBases,
    outs: state.outs + outsRecorded,
    currentBatterIndex: state.currentBatterIndex + 1,
  };
  // Each lineup keeps its own place in the order across innings
  if (state.lineupIndex) {
    const next: [number, number] = [...state.lineupIndex];
    next[side] += 1;
    newState.lineupIndex = next;
  }

  // Update score
  if (runsScored > 0) {
    if (state.isTopOfInning) {
      newState.scores = [state.scores[0] + runsScored, state.scores[1]];
    } else {
      newState.scores = [state.scores[0], state.scores[1] + runsScored];
    }
  }

  // Track canonical stats
  const teamIdx = state.isTopOfInning ? 0 : 1;

  // Ensure inningScores array is large enough
  if (!newState.inningScores) {
    newState.inningScores = [];
  }
  while (newState.inningScores.length < state.inning) {
    newState.inningScores.push([0, 0]);
  }
  if (runsScored > 0) {
    const inningEntry = newState.inningScores[state.inning - 1];
    inningEntry[teamIdx] += runsScored;
  }

  // Ensure teamStats exist
  if (!newState.teamStats) {
    newState.teamStats = [emptyTeamStats(), emptyTeamStats()];
  }
  const stats = newState.teamStats[teamIdx];
  if (outcome === 'homeRun') {
    stats.hits++;
    stats.homeRuns++;
  } else if (outcome === 'single' || outcome === 'double' || outcome === 'triple') {
    stats.hits++;
  } else if (outcome === 'walk') {
    stats.walks++;
  } else if (outcome === 'strikeout') {
    stats.strikeouts++;
  }

  // Handle inning transitions
  handleInningLogic(newState);

  // Generate description
  const batterName = batter?.playerData?.name || fallbackBatterData?.fullName || `Batter #${batter?.mlbPlayerId ?? '?'}`;
  const pitcherName = pitcher?.playerData?.name || fallbackPitcherData?.fullName || `Pitcher #${pitcher?.mlbPlayerId ?? '?'}`;
  const description = generateDescription(outcome, batterName, pitcherName, runsScored, nextRandom(game));

  if (!game.simulation) {
    game.simulation = createSimulationConfig();
  }
  game.simulation.turnIndex += 1;
  game.state = newState;

  return {
    diceRolls: input.diceRolls,
    outcome,
    runsScored,
    outsRecorded,
    description,
    playContext,
    batter: {
      mlbId: batter?.mlbPlayerId || 0,
      name: batterName,
    },
    batterStats: {
      avg: batterStats.avg,
      ops: batterStats.ops,
    },
    pitcher: {
      mlbId: pitcher?.mlbPlayerId || 0,
      name: pitcherName,
    },
    pitcherStats: {
      era: pitcherStats.era,
      whip: pitcherStats.whip,
      kPer9: pitcherStats.kPer9,
    },
    newState,
    sim: simulationSnapshot(game),
  };
}

function isUserTurn(game: Game, userId: string): boolean {
  if (!game.state) return false;
  // Against the computer the human rolls for both sides, one at-bat at a time
  if (game.opponent === 'cpu') return userId === game.homeUserId;
  // Top of inning = visitor bats (visitor rolls); bottom = home bats
  return game.state.isTopOfInning ? userId === game.visitorUserId : userId === game.homeUserId;
}

function sideOf(game: Game, userId: string): 'home' | 'visitor' | null {
  if (userId === game.homeUserId) return 'home';
  if (userId === game.visitorUserId) return 'visitor';
  return null;
}

async function loadForParticipant(gameId: string, userId: string): Promise<Game> {
  const game = await gameRepository.getById(gameId);
  if (!game) {
    throw new GameError('not_found', 'Game not found', 404);
  }
  if (!sideOf(game, userId)) {
    throw new GameError('forbidden', 'You are not a participant in this game', 403);
  }
  return game;
}

async function saveOrConflict(game: Game): Promise<void> {
  try {
    await gameRepository.update(game);
  } catch (error) {
    if (error instanceof GameConflictError) {
      throw new GameError('conflict', 'Game changed, please retry', 409);
    }
    throw error;
  }
}

function finish(game: Game, winnerId: string, reason: GameEndReason): GameEndResult {
  const loserId = game.homeUserId === winnerId ? game.visitorUserId! : game.homeUserId;

  game.status = 'completed';
  game.winnerId = winnerId;
  game.loserId = loserId;
  game.endReason = reason;
  game.completedAt = new Date().toISOString();

  return { winnerId, loserId, finalScore: game.state?.scores, reason };
}

/**
 * Take the current player's turn: roll server-side, resolve the at-bat, end
 * the game if it's over, and persist it all as one versioned write.
 */
export async function playTurn(gameId: string, userId: string, call?: CallInput): Promise<TurnResult> {
  const game = await loadForParticipant(gameId, userId);
  if (game.status !== 'active') {
    throw new GameError('game_not_active', 'Game is not active', 400);
  }
  if (!isUserTurn(game, userId)) {
    throw new GameError('not_your_turn', "It's not your turn", 409);
  }

  const d1 = Math.floor(nextRandom(game) * 6) + 1;
  const d2 = Math.floor(nextRandom(game) * 6) + 1;

  // Against the computer the player manages the home club: a call answered
  // for the pending moment tilts this at-bat, as do coaches and difficulty
  const manager = game.opponent === 'cpu' ? game.manager : undefined;
  const before = game.state!;
  const userBatting = !before.isTopOfInning;
  const moment = manager?.pending ?? null;
  let grade: Grade | undefined;
  if (manager && moment) {
    if (call && call.id === moment.id && isGrade(call.grade)) grade = call.grade;
    manager.calls[grade ?? 'skipped'] += 1;
  }

  const result = await applyMove(game, {
    diceRolls: [d1, d2],
    tilt: manager ? tiltFor(manager.config, userBatting, grade) : 0,
  });
  const play: PlayRecord = { ...result, moveNumber: game.simulation!.turnIndex };

  if (manager) {
    const after = result.newState;
    const halfEnded = before.outs + result.outsRecorded >= 3;
    const events = scorePlay({
      outcome: result.outcome,
      runsScored: result.runsScored,
      userBatting,
      call: grade,
      cleanInning: !userBatting && halfEnded && (after.inningScores?.[before.inning - 1]?.[0] ?? 0) === 0,
    });
    if (after.isGameOver) {
      const won = after.scores[1] > after.scores[0];
      events.push(...scoreResult(won, after.scores, userBatting && result.runsScored > 0));
    }
    bank(manager, events);
    play.manager = {
      call: moment && grade ? { kind: moment.kind, grade } : undefined,
      events,
      points: manager.points,
    };

    // Line up the next call. The seed comes from the turn number so asking
    // never disturbs a deterministic game's dice
    const turn = game.simulation!.turnIndex;
    manager.pending = nextMoment(after, manager, turn, ((turn * 2654435761) % 1_000_003) / 1_000_003);
    if (manager.pending) {
      manager.momentsOffered += 1;
      manager.offeredBySide[manager.pending.side] += 1;
      manager.lastMomentTurn = turn;
    }
  }

  game.recentPlays = [...(game.recentPlays ?? []), play].slice(-RECENT_PLAYS_LIMIT);

  if (result.newState.isGameOver) {
    const [visitorScore, homeScore] = result.newState.scores;
    const winnerId = homeScore > visitorScore ? game.homeUserId : game.visitorUserId!;
    finish(game, winnerId, 'completed');
  }

  await saveOrConflict(game);

  // Bank the game into the manager's career once the result is safely stored
  if (manager && game.status === 'completed') {
    manager.report = await recordGame(game.homeUserId, {
      points: manager.points,
      won: game.winnerId === game.homeUserId,
      counts: manager.config.career,
    });
    await saveOrConflict(game);
  }

  // History is best effort: the versioned game row above is the source of truth
  try {
    await gameRepository.appendMove(gameId, {
      moveNumber: play.moveNumber,
      userId,
      inning: result.playContext.inning,
      isTopOfInning: result.playContext.isTopOfInning,
      diceRolls: result.diceRolls,
      outcome: result.outcome,
      description: result.description,
      runsScored: result.runsScored,
      stateAfter: result.newState,
    });
  } catch (error) {
    console.error(`Failed to record move ${play.moveNumber} for game ${gameId}:`, error);
  }

  await notifyGameUpdated(gameId, game.version!);
  return { play, game };
}

/**
 * End a game early, with the given user as the winner.
 */
export async function endGame(
  gameId: string,
  winnerId: string,
  reason: GameEndReason = 'forfeit'
): Promise<GameEndResult> {
  const game = await gameRepository.getById(gameId);
  if (!game) {
    throw new GameError('not_found', 'Game not found', 404);
  }

  const result = finish(game, winnerId, reason);
  await saveOrConflict(game);

  // Walking out on the computer is a loss on the manager's record, with no points
  if (game.opponent === 'cpu' && game.manager && !game.manager.report && winnerId === CPU_USER_ID) {
    game.manager.pending = null;
    game.manager.report = await recordGame(game.homeUserId, { points: 0, won: false, counts: false });
    await saveOrConflict(game);
  }
  await notifyGameUpdated(gameId, game.version!);
  return result;
}

/**
 * Called periodically by each player on the game screen. Records presence
 * and forfeits an opponent who has been gone longer than the timeout.
 */
export async function heartbeat(gameId: string, userId: string, now = new Date()): Promise<HeartbeatResult> {
  const game = await loadForParticipant(gameId, userId);
  const side = sideOf(game, userId)!;
  await gameRepository.touchPresence(gameId, side, now.toISOString());

  let opponentIdleMs: number | null = null;
  let status = game.status;
  let version = game.version ?? 0;

  // The computer never leaves
  if (game.status === 'active' && game.opponent !== 'cpu') {
    const opponentSeen = side === 'home' ? game.visitorLastSeenAt : game.homeLastSeenAt;
    // Before the first heartbeat, measure from when the game started
    const since = opponentSeen ?? game.startedAt ?? game.createdAt;
    opponentIdleMs = Math.max(0, now.getTime() - new Date(since).getTime());

    if (opponentIdleMs > DISCONNECT_TIMEOUT_MS) {
      try {
        finish(game, userId, 'disconnect_timeout');
        await saveOrConflict(game);
        await notifyGameUpdated(gameId, game.version!);
        status = game.status;
        version = game.version!;
      } catch (error) {
        // Someone else changed the game first (e.g. the opponent came back and rolled)
        if (!(error instanceof GameError && error.code === 'conflict')) throw error;
      }
    }
  }

  return { status, version, opponentIdleMs, timeoutMs: DISCONNECT_TIMEOUT_MS };
}

/**
 * Clear all games (for testing)
 */
export async function clearAllGames(): Promise<void> {
  await gameRepository.clear();
}
