/**
 * The tension ladder (GAME-FEEL §4): what's at stake before the next roll.
 */

import type { GameState } from '../types';
import { maxRunsAtStake } from './bases';
import type { Side } from './types';

export type TensionLevel = 0 | 1 | 2 | 3;

export interface Tension {
  level: TensionLevel;
  /** Banner text, or null when calm */
  label: string | null;
  /** Most runs one swing could bring in */
  atStake: number;
}

/** The game is late and close: 7th or later, within 2 runs */
export function isLateAndClose(state: GameState): boolean {
  return state.inning >= 7 && Math.abs(state.scores[0] - state.scores[1]) <= 2;
}

export function tensionFor(state: GameState | null): Tension {
  if (!state || state.isGameOver) return { level: 0, label: null, atStake: 0 };

  const [first, second, third] = state.bases;
  const runnersOn = state.bases.filter(Boolean).length;
  const atStake = maxRunsAtStake(state.bases);
  const battingSide: Side = state.isTopOfInning ? 0 : 1;
  const batting = state.scores[battingSide];
  const fielding = state.scores[battingSide === 0 ? 1 : 0];
  const deficit = fielding - batting;

  // Bottom of the 9th or later, home team within reach: one swing can end it
  const walkOffChance = !state.isTopOfInning && state.inning >= 9 && deficit >= 0 && deficit < atStake;
  if (walkOffChance) return { level: 3, label: 'Walk-off chance', atStake };

  if (first && second && third) return { level: 3, label: 'Bases loaded · Grand slam watch', atStake };

  // Late and close, and one swing could tie it or take the lead. The batter
  // is run number `atStake`: it ties when deficit === atStake.
  if (isLateAndClose(state) && deficit >= 0 && deficit <= atStake) {
    const label =
      deficit === atStake
        ? 'Tying run at the plate'
        : deficit === atStake - 1
          ? 'Go-ahead run at the plate'
          : 'Go-ahead run on base';
    return { level: 3, label, atStake };
  }

  if (second || third) {
    return {
      level: 2,
      label: state.outs === 2 ? 'Two outs · Runners in scoring position' : 'Runners in scoring position',
      atStake,
    };
  }

  if (runnersOn > 0) {
    return { level: state.outs === 2 ? 2 : 1, label: state.outs === 2 ? 'Two outs · Runner on' : 'Runner on', atStake };
  }

  return { level: 0, label: null, atStake };
}
