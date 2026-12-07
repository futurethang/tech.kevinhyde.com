/**
 * Plays the way the server reports them, following its base-running and
 * inning rules (backend services/game-engine.ts). Used by the unit tests and
 * by the FX Lab to stage any moment without a game. Never used in a real game:
 * there the server decides (GAME-FEEL H1).
 */

import type { GameState, OutcomeType, TeamStats } from '../types';
import type { RollResultEvent } from '../types/contracts/index.js';

export type Bases = [boolean, boolean, boolean];

export const ADVANCE: Record<OutcomeType, (b: Bases) => { bases: Bases; runs: number }> = {
  homeRun: (b) => ({ bases: [false, false, false], runs: 1 + b.filter(Boolean).length }),
  triple: (b) => ({ bases: [false, false, true], runs: b.filter(Boolean).length }),
  double: (b) => ({ bases: [false, true, b[0]], runs: (b[2] ? 1 : 0) + (b[1] ? 1 : 0) }),
  single: (b) => ({ bases: [true, b[0], b[1]], runs: b[2] ? 1 : 0 }),
  walk: (b) =>
    b[0] && b[1] && b[2]
      ? { bases: [true, true, true], runs: 1 }
      : b[0] && b[1]
        ? { bases: [true, true, true], runs: 0 }
        : b[0]
          ? { bases: [true, true, b[2]], runs: 0 }
          : { bases: [true, b[1], b[2]], runs: 0 },
  strikeout: (b) => ({ bases: [...b], runs: 0 }),
  groundOut: (b) => ({ bases: [...b], runs: 0 }),
  flyOut: (b) => ({ bases: [...b], runs: 0 }),
};

const OUTS: OutcomeType[] = ['strikeout', 'groundOut', 'flyOut'];
const HITS: OutcomeType[] = ['single', 'double', 'triple', 'homeRun'];

export function simState(overrides: Partial<GameState> = {}): GameState {
  return {
    inning: 3,
    isTopOfInning: false,
    outs: 0,
    scores: [0, 0],
    bases: [false, false, false],
    currentBatterIndex: 10,
    inningScores: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    ...overrides,
  };
}

function tally(stats: TeamStats | undefined, outcome: OutcomeType): TeamStats | undefined {
  if (!stats) return stats;
  return {
    hits: stats.hits + (HITS.includes(outcome) ? 1 : 0),
    homeRuns: stats.homeRuns + (outcome === 'homeRun' ? 1 : 0),
    walks: stats.walks + (outcome === 'walk' ? 1 : 0),
    strikeouts: stats.strikeouts + (outcome === 'strikeout' ? 1 : 0),
  };
}

export interface SimOptions {
  dice?: [number, number];
  turnIndex?: number;
  batter?: string;
  pitcher?: string;
}

/** One play, reported the way the server would */
export function simPlay(prev: GameState, outcome: OutcomeType, opts: SimOptions = {}): RollResultEvent {
  const { bases, runs } = ADVANCE[outcome](prev.bases);
  const side = prev.isTopOfInning ? 0 : 1;
  const outsRecorded = OUTS.includes(outcome) ? 1 : 0;
  const scores: [number, number] = [...prev.scores];
  scores[side] += runs;

  const inningScores = (prev.inningScores ?? []).map((pair) => [...pair] as [number, number]);
  while (inningScores.length < prev.inning) inningScores.push([0, 0]);
  inningScores[prev.inning - 1][side] += runs;

  const teamStats = prev.teamStats
    ? ((side === 0 ? [tally(prev.teamStats[0], outcome), prev.teamStats[1]] : [prev.teamStats[0], tally(prev.teamStats[1], outcome)]) as [
        TeamStats,
        TeamStats,
      ])
    : undefined;

  let next: GameState = {
    ...prev,
    bases,
    outs: prev.outs + outsRecorded,
    scores,
    inningScores,
    teamStats,
    currentBatterIndex: prev.currentBatterIndex + 1,
  };
  if (!next.isTopOfInning && next.inning >= 9 && scores[1] > scores[0]) {
    next = { ...next, isGameOver: true };
  } else if (next.outs >= 3) {
    next = { ...next, outs: 0, bases: [false, false, false] };
    if (prev.isTopOfInning) next = { ...next, isTopOfInning: false };
    else if (prev.inning >= 9 && scores[0] !== scores[1]) next = { ...next, isGameOver: true };
    else next = { ...next, isTopOfInning: true, inning: prev.inning + 1 };
  }

  const [d1, d2] = opts.dice ?? [3, 4];
  return {
    diceRolls: [d1, d2],
    outcome,
    runsScored: runs,
    outsRecorded,
    description: '',
    playContext: { inning: prev.inning, isTopOfInning: prev.isTopOfInning },
    batter: { mlbId: 1, name: opts.batter ?? 'Aaron Judge' },
    batterStats: { avg: 0.3, ops: 1 },
    pitcher: { mlbId: 2, name: opts.pitcher ?? 'Logan Gilbert' },
    pitcherStats: { era: 3, whip: 1.1, kPer9: 9 },
    newState: next,
    sim: { mode: 'deterministic', turnIndex: opts.turnIndex ?? 1 },
  };
}
