/**
 * A tap (or Space/Enter) gets a short automatic shake before the throw, so a
 * quick roll still has its wind-up beat (GAME-FEEL §1 beat 1).
 */

import { useShowStore } from './showStore';

const QUICK_SHAKE_MS = 170;

export function useQuickRoll(onThrow: () => void) {
  const windup = useShowStore((s) => s.windup);
  const launch = useShowStore((s) => s.launch);
  return () => {
    if (useShowStore.getState().phase !== 'idle') return;
    windup();
    setTimeout(() => {
      launch('mine');
      onThrow();
    }, QUICK_SHAKE_MS);
  };
}
