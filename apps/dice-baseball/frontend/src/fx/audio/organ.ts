/**
 * The ballpark organ: a tonewheel-style voice (additive drawbars, key click,
 * percussion, vibrato and a rotary-speaker wobble) and the riffs it plays.
 * Every tune is public domain (GAME-FEEL §8).
 */

import { ahr, chain, filter, gain, midiToHz, noise, osc, startNoise, type Kit } from './synth';

/** Drawbars as harmonic multiples and levels, roughly 88 8600 000 with a touch of 4' */
const DRAWBARS: [number, number][] = [
  [0.5, 0.45],
  [1, 1],
  [2, 0.8],
  [3, 0.55],
  [4, 0.4],
  [6, 0.18],
  [8, 0.14],
];

const NOTE: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

/** "G4" → 67 */
export function midi(name: string): number {
  const m = /^([A-G]#?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Bad note ${name}`);
  return 12 * (Number(m[2]) + 1) + NOTE[m[1]];
}

/** One organ note (or chord) starting at t for dur seconds */
export function organ(kit: Kit, dest: AudioNode, t: number, notes: number[], dur: number, peak = 0.22): void {
  const { ctx } = kit;
  const env = gain(ctx);
  ahr(env.gain, t, peak, 0.008, Math.max(0, dur - 0.02), 0.09);

  // Rotary speaker: a gentle amplitude wobble
  const rotor = osc(ctx, 'sine', 5.8);
  const rotorDepth = gain(ctx, peak * 0.12);
  chain(rotor, rotorDepth, env.gain);

  const tone = filter(ctx, 'lowpass', 4200, 0.5);
  chain(tone, env, dest);

  const vibrato = osc(ctx, 'sine', 6.6);
  const stop = t + dur + 0.15;

  for (const note of notes) {
    const f = midiToHz(note);
    for (const [mult, level] of DRAWBARS) {
      const o = osc(ctx, 'sine', f * mult);
      const depth = gain(ctx, f * mult * 0.004);
      chain(vibrato, depth, o.frequency);
      const g = gain(ctx, (level * 0.16) / Math.sqrt(notes.length));
      chain(o, g, tone);
      o.start(t);
      o.stop(stop);
    }
    // Percussion: the 3rd harmonic struck and decaying, the classic organ "pop"
    const perc = osc(ctx, 'sine', f * 3);
    const pg = gain(ctx);
    ahr(pg.gain, t, 0.12 / Math.sqrt(notes.length), 0.002, 0, 0.22);
    chain(perc, pg, tone);
    perc.start(t);
    perc.stop(t + 0.3);
  }

  // Key click
  const click = noise(kit, 'white');
  const cf = filter(ctx, 'bandpass', 3000, 0.8);
  const cg = gain(ctx);
  ahr(cg.gain, t, 0.05, 0.001, 0, 0.012);
  chain(click, cf, cg, dest);
  startNoise(click, t, 0.02);

  rotor.start(t);
  rotor.stop(stop);
  vibrato.start(t);
  vibrato.stop(stop);
}

type Step = [notes: string | string[], beats: number, gap?: number];

/** Play a phrase: each step is a note or chord, a length in beats, and an optional staccato gap */
export function phrase(kit: Kit, dest: AudioNode, t: number, steps: Step[], beat: number, peak = 0.22): number {
  let at = t;
  for (const [notes, beats, gap = 0.12] of steps) {
    const list = (Array.isArray(notes) ? notes : [notes]).filter((n) => n !== 'rest');
    const len = beats * beat;
    if (list.length) organ(kit, dest, at, list.map(midi), len * (1 - gap), peak);
    at += len;
  }
  return at;
}

/** The first pitch: an original fanfare, three hits and a climb to the big chord */
export function playBall(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(
    kit,
    dest,
    t,
    [
      [['C4', 'E4', 'G4'], 0.75, 0.3],
      [['C4', 'E4', 'G4'], 0.75, 0.3],
      [['C4', 'E4', 'G4'], 1, 0.2],
      ['rest', 0.5],
      [['D4', 'F4', 'A4'], 0.75],
      [['E4', 'G4', 'B4'], 0.75],
      ['G4', 0.5],
      ['C5', 0.5],
      ['E5', 0.5],
      [['G5', 'E5', 'C5', 'C4'], 4, 0.03],
    ],
    0.15,
    0.24 * level
  );
}

/** "Charge!": the bugle call every ballpark organ plays */
export function charge(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(
    kit,
    dest,
    t,
    [
      ['G4', 1],
      ['C5', 1],
      ['E5', 1],
      [['G5', 'C5', 'E5'], 2.2, 0.2],
      ['E5', 0.8],
      [['G5', 'C5', 'E5', 'C4'], 4, 0.05],
    ],
    0.155,
    0.24 * level
  );
}

/** "Ta-DA!" */
export function stab(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(kit, dest, t, [[['G3', 'B3', 'D4', 'G4'], 0.6, 0.2], [['C4', 'E4', 'G4', 'C5'], 1.8, 0.1]], 0.16, 0.24 * level);
}

/** A three-note lift as a batter takes his base or walks up */
export function walkup(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(kit, dest, t, [['C5', 0.5], ['E5', 0.5], [['G5', 'C5'], 1.2, 0.1]], 0.16, 0.18 * level);
}

/** The chromatic climb that starts a rally */
export function climb(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  const steps: Step[] = ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4'].map((n) => [n, 0.5, 0.25] as Step);
  steps.push([['G4', 'C5', 'E5'], 2, 0.05]);
  return phrase(kit, dest, t, steps, 0.15, 0.2 * level);
}

/** Wah, wah, wah, waaah */
export function womp(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(kit, dest, t, [['G4', 1.2, 0.15], ['F#4', 1.2, 0.15], ['F4', 1.2, 0.15], ['E4', 4, 0.05]], 0.2, 0.18 * level);
}

/** "Take Me Out to the Ball Game" (1908), the opening lines, in 3/4 */
export function stretch(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(
    kit,
    dest,
    t,
    [
      [['C4', 'C3'], 2],
      ['C5', 1],
      ['A4', 1],
      ['G4', 1],
      ['E4', 1],
      [['G4', 'C4', 'E4'], 3, 0.06],
      [['D4', 'B3', 'G3'], 3, 0.1],
      [['C4', 'C3'], 2],
      ['C5', 1],
      ['A4', 1],
      ['G4', 1],
      ['E4', 1],
      [['G4', 'C4', 'E4'], 5, 0.06],
    ],
    0.3,
    0.2 * level
  );
}

/** A short fill between halves */
export function inningFill(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  return phrase(kit, dest, t, [['G4', 0.5], ['B4', 0.5], ['D5', 0.5], ['G5', 0.5], [['C5', 'E5', 'G5', 'C4'], 2.5, 0.05]], 0.14, 0.18 * level);
}

/** Charge, then a run up to the top */
export function victory(kit: Kit, dest: AudioNode, t: number, level = 1): number {
  const end = charge(kit, dest, t, level);
  return phrase(
    kit,
    dest,
    end - 0.3,
    [['C5', 0.5], ['E5', 0.5], ['G5', 0.5], ['C6', 0.5], ['G5', 0.5], ['C6', 0.5], [['C6', 'G5', 'E5', 'C5'], 4, 0.02]],
    0.13,
    0.22 * level
  );
}
