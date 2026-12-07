/**
 * Haptics (GAME-FEEL §11). The more common the moment, the subtler the buzz.
 * navigator.vibrate is Android-only; elsewhere this does nothing.
 */

export function buzz(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const p = Array.isArray(pattern) ? pattern : [pattern];
  if (!p.length) return;
  try {
    navigator.vibrate(p);
  } catch {
    // Some browsers throw when not triggered by a gesture; it's only a buzz
  }
}

export const HAPTIC = {
  windupTick: 8,
  dieLock: 18,
} as const;
