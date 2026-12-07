/**
 * Runner paths for a play, mirroring the server's advanceRunners rules
 * (backend/src/services/game-engine.ts). Used only to animate: the bases the
 * server returns are always what the screen settles on (GAME-FEEL H2).
 */

import type { OutcomeType } from '../types';
import type { Point, RunnerMove } from './types';

type Bases = [boolean, boolean, boolean];

/** Base positions on the Field SVG; index 0 and 4 are home plate */
export const BASE_POINTS: Point[] = [
  { x: 200, y: 350 },
  { x: 271, y: 279 },
  { x: 200, y: 208 },
  { x: 129, y: 279 },
  { x: 200, y: 350 },
];

/**
 * Where everyone goes on this play. Runners are listed lead runner first, so
 * the runner from third scores before the batter leaves the box.
 */
export function runnerMoves(bases: Bases, outcome: OutcomeType): RunnerMove[] {
  const moves: RunnerMove[] = [];
  const on = (base: 1 | 2 | 3) => bases[base - 1];

  switch (outcome) {
    case 'homeRun':
      for (const base of [3, 2, 1] as const) if (on(base)) moves.push({ from: base, to: 4 });
      moves.push({ from: 0, to: 4 });
      break;
    case 'triple':
      for (const base of [3, 2, 1] as const) if (on(base)) moves.push({ from: base, to: 4 });
      moves.push({ from: 0, to: 3 });
      break;
    case 'double':
      if (on(3)) moves.push({ from: 3, to: 4 });
      if (on(2)) moves.push({ from: 2, to: 4 });
      if (on(1)) moves.push({ from: 1, to: 3 });
      moves.push({ from: 0, to: 2 });
      break;
    case 'single':
      if (on(3)) moves.push({ from: 3, to: 4 });
      if (on(2)) moves.push({ from: 2, to: 3 });
      if (on(1)) moves.push({ from: 1, to: 2 });
      moves.push({ from: 0, to: 1 });
      break;
    case 'walk':
      // Only forced runners move
      if (on(1) && on(2) && on(3)) moves.push({ from: 3, to: 4 });
      if (on(1) && on(2)) moves.push({ from: 2, to: 3 });
      if (on(1)) moves.push({ from: 1, to: 2 });
      moves.push({ from: 0, to: 1 });
      break;
    default:
      break;
  }
  return moves;
}

/** The bases after the moves, before any end-of-inning clearing */
export function basesAfter(bases: Bases, moves: RunnerMove[]): Bases {
  const next: Bases = [...bases];
  for (const move of moves) {
    if (move.from > 0) next[move.from - 1] = false;
  }
  for (const move of moves) {
    if (move.to < 4) next[move.to - 1] = true;
  }
  return next;
}

/** The corner points a runner passes through, start and end included */
export function runnerPath(move: RunnerMove): Point[] {
  const points: Point[] = [];
  for (let base = move.from; base <= move.to; base++) points.push(BASE_POINTS[base]);
  return points;
}

/** How many runs one swing could bring in right now: everyone on, plus the batter */
export function maxRunsAtStake(bases: Bases): number {
  return bases.filter(Boolean).length + 1;
}
