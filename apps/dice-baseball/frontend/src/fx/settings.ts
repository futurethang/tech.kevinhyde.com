/**
 * The one sound control (GAME-FEEL R3): All → Sounds → Off, remembered.
 */

import { create } from 'zustand';
import { audio, type SoundMode } from './audio/engine';
import { hush } from './voice';

const KEY = 'dice-baseball:sound';
const ORDER: SoundMode[] = ['all', 'sfx', 'off'];

function load(): SoundMode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'all' || saved === 'sfx' || saved === 'off') return saved;
  } catch {
    // private mode
  }
  return 'all';
}

interface SoundSettings {
  mode: SoundMode;
  cycle: () => void;
  setMode: (mode: SoundMode) => void;
}

export const useSoundSettings = create<SoundSettings>((set, get) => {
  const initial = load();
  audio.setMode(initial);
  return {
    mode: initial,
    cycle: () => get().setMode(ORDER[(ORDER.indexOf(get().mode) + 1) % ORDER.length]),
    setMode: (mode) => {
      audio.setMode(mode);
      if (mode !== 'all') hush();
      try {
        localStorage.setItem(KEY, mode);
      } catch {
        // private mode
      }
      set({ mode });
    },
  };
});

/**
 * Automation only: end-to-end tests run every show timer on a faster clock
 * (GAME-FEEL §10). Players never set this; anything outside (0, 1] means 1.
 */
export function fxTimeScale(): number {
  try {
    const scale = Number(localStorage.getItem('dice-baseball:fx-time-scale'));
    return scale > 0 && scale <= 1 ? scale : 1;
  } catch {
    return 1;
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
