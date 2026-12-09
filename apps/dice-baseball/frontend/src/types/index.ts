/**
 * Shared Types - Dice Baseball V2 Frontend
 */

import type { RollResultEvent } from './contracts/index.js';

// ============================================
// AUTH TYPES
// ============================================

export interface User {
  id: string;
  email: string;
  displayName: string;
  wins: number;
  losses: number;
  createdAt: string;
}

// ============================================
// MLB PLAYER TYPES
// ============================================

export interface BattingStats {
  gamesPlayed: number;
  atBats: number;
  runs: number;
  hits: number;
  doubles: number;
  triples: number;
  homeRuns: number;
  rbi: number;
  walks: number;
  strikeouts: number;
  stolenBases: number;
  avg: number;
  obp: number;
  slg: number;
  ops: number;
}

export interface PitchingStats {
  gamesPlayed: number;
  gamesStarted: number;
  wins: number;
  losses: number;
  era: number;
  inningsPitched: number;
  hits: number;
  runs: number;
  earnedRuns: number;
  homeRuns: number;
  walks: number;
  strikeouts: number;
  whip: number;
  kPer9: number;
  bbPer9: number;
  hrPer9: number;
}

export interface MLBPlayer {
  mlbId: number;
  fullName: string;
  firstName: string;
  lastName: string;
  primaryPosition: string;
  currentTeam: string | null;
  currentTeamId: number | null;
  photoUrl?: string;
  battingStats?: BattingStats | null;
  pitchingStats?: PitchingStats | null;
  seasonYear?: number;
  isActive: boolean;
  lastUpdated: string;
  salary?: number;
}

// ============================================
// TEAM TYPES
// ============================================

export type Position = 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF' | 'DH' | 'SP';

export interface RosterSlot {
  position: Position;
  mlbPlayerId: number;
  battingOrder: number | null;
  player?: MLBPlayer;
}

export interface Team {
  id: string;
  name: string;
  userId: string;
  isActive: boolean;
  rosterComplete: boolean;
  roster: RosterSlot[];
  createdAt: string;
}

// ============================================
// TIER TYPES
// ============================================

export type GameTier = 'arcade' | 'teamBuilder' | 'manager';

export interface TierProfile {
  tier: GameTier;
  teamSource: 'preset' | 'custom';
  salaryCap: number | null;
  rosterSize: number;
  allowBattingOrderEdit: boolean;
  allowPinchHitters: boolean;
  pinchHitLimit: number | null;
  allowPitchingChanges: boolean;
  allowDefensiveSubstitutions: boolean;
  enablePitcherFatigue: boolean;
  enablePlatoonSplits: boolean;
  enableSituationalModifiers: boolean;
  allowWagers: boolean;
}

export const TIER_PROFILES: Record<GameTier, TierProfile> = {
  arcade: {
    tier: 'arcade',
    teamSource: 'preset',
    salaryCap: null,
    rosterSize: 10,
    allowBattingOrderEdit: false,
    allowPinchHitters: false,
    pinchHitLimit: null,
    allowPitchingChanges: false,
    allowDefensiveSubstitutions: false,
    enablePitcherFatigue: false,
    enablePlatoonSplits: false,
    enableSituationalModifiers: false,
    allowWagers: false,
  },
  teamBuilder: {
    tier: 'teamBuilder',
    teamSource: 'custom',
    salaryCap: 250_000_000,
    rosterSize: 10,
    allowBattingOrderEdit: true,
    allowPinchHitters: true,
    pinchHitLimit: 3,
    allowPitchingChanges: false,
    allowDefensiveSubstitutions: false,
    enablePitcherFatigue: false,
    enablePlatoonSplits: false,
    enableSituationalModifiers: false,
    allowWagers: false,
  },
  manager: {
    tier: 'manager',
    teamSource: 'custom',
    salaryCap: 180_000_000,
    rosterSize: 25,
    allowBattingOrderEdit: true,
    allowPinchHitters: true,
    pinchHitLimit: null,
    allowPitchingChanges: true,
    allowDefensiveSubstitutions: true,
    enablePitcherFatigue: true,
    enablePlatoonSplits: true,
    enableSituationalModifiers: true,
    allowWagers: true,
  },
};

// ============================================
// GAME TYPES
// ============================================

export type GameStatus = 'waiting' | 'active' | 'completed' | 'abandoned';

export type OutcomeType =
  | 'homeRun'
  | 'triple'
  | 'double'
  | 'single'
  | 'walk'
  | 'strikeout'
  | 'groundOut'
  | 'flyOut';

export interface TeamStats {
  hits: number;
  homeRuns: number;
  strikeouts: number;
  walks: number;
}

export interface GameState {
  inning: number;
  isTopOfInning: boolean;
  outs: number;
  scores: [number, number]; // [visitor, home]
  bases: [boolean, boolean, boolean]; // [1st, 2nd, 3rd]
  currentBatterIndex: number;
  /** Where each lineup is up to: [visitor, home] */
  lineupIndex?: [number, number];
  isGameOver?: boolean;
  winner?: string;
  inningScores?: Array<[number, number]>; // per-inning [visitor, home] runs
  teamStats?: [TeamStats, TeamStats]; // [visitor, home]
}

export interface Game {
  id: string;
  joinCode: string;
  tier?: GameTier;
  rules?: TierProfile;
  homeTeamId: string;
  homeUserId: string;
  visitorTeamId: string | null;
  visitorUserId: string | null;
  status: GameStatus;
  state?: GameState;
  homeTeam?: Team;
  visitorTeam?: Team;
  createdAt: string;
  completedAt?: string;
  winnerId?: string;
  loserId?: string;
  endReason?: 'completed' | 'forfeit' | 'disconnect_timeout';
  /** Most recent plays, so a client that refetches can replay what it missed. */
  recentPlays?: PlayRecord[];
  /** Bumped by the server on every change. */
  version?: number;
  /** 'cpu' when the visitor is the computer; you roll for both sides */
  opponent?: 'human' | 'cpu';
  /** Manager calls and points; only in games against the computer. */
  manager?: ManagerState;
}

// ============================================
// MANAGER (calls, points, career)
// ============================================

export type MomentKind = 'greenLight' | 'signs' | 'shift' | 'moundVisit';
export type Grade = 'perfect' | 'good' | 'miss';
export type PointKind = 'baseball' | 'call' | 'result';

export interface Moment {
  id: number;
  kind: MomentKind;
  side: 'batting' | 'fielding';
  reason: string;
  seed: number;
  /** Puzzle difficulty, 1 to 5 */
  level: number;
  /** Scouting level, 0 to 5: more forgiving puzzles */
  ease: number;
}

export interface PointEvent {
  label: string;
  points: number;
  kind: PointKind;
}

export interface GameReport {
  won: boolean;
  total: number;
  promoted: boolean;
  pennant: boolean;
  nextStageName: string | null;
}

export interface ManagerState {
  config: { career: boolean; rung: number; season: number; stageName: string; momentBudget: number };
  pending: Moment | null;
  momentsOffered: number;
  points: number;
  tally: Record<PointKind, number>;
  calls: Record<Grade | 'skipped', number>;
  report?: GameReport;
}

export interface PlayManager {
  call?: { kind: MomentKind; grade: Grade };
  events: PointEvent[];
  points: number;
}

export type UpgradeKey = 'hitting' | 'pitching' | 'scouting' | 'bench';

export interface Career {
  points: number;
  lifetimePoints: number;
  rung: number;
  season: number;
  wins: number;
  losses: number;
  gamesPlayed: number;
  pennants: number;
  bestGame: number;
  upgrades: Record<UpgradeKey, number>;
}

export interface CareerSummary {
  career: Career;
  rank: { level: number; title: string; floor: number; next: number | null };
  ladder: Array<{ name: string; clubId: string; blurb: string; status: 'won' | 'next' | 'locked' }>;
  upgrades: Array<{
    key: UpgradeKey;
    name: string;
    role: string;
    blurb: string;
    perLevel: string;
    level: number;
    maxLevel: number;
    cost: number | null;
  }>;
}

/** The computer's user id in games against the CPU. */
export const CPU_USER_ID = 'cpu';

// ============================================
// CLUBS (real MLB teams as ready-made lineups)
// ============================================

export interface Club {
  id: string;
  name: string;
  nickname: string;
  league: 'AL' | 'NL';
  division: 'East' | 'Central' | 'West';
  colors: [string, string];
}

export interface LineupEntry {
  position: Position;
  battingOrder: number | null;
  mlbPlayerId: number;
  name: string;
  primaryPosition: string;
  line: string;
}

export type PlayRecord = RollResultEvent & { moveNumber: number; manager?: PlayManager };

export interface PlayResult {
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
  batterStats?: {
    avg: number;
    ops: number;
  };
  pitcher: { mlbId: number; name: string };
  pitcherStats?: {
    era: number;
    whip: number;
    kPer9: number;
  };
  newState: GameState;
  sim?: {
    mode: 'default' | 'deterministic';
    seed?: string;
    turnIndex: number;
  };
}

// ============================================
// API RESPONSE TYPES
// ============================================

export interface ApiError {
  error: string;
  message: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}
