/**
 * Placeholder recipes for every cue, synthesized in Web Audio.
 *
 * To replace a placeholder with a produced sound, put the file in
 * public/sfx/ and map the cue here in SAMPLE_OVERRIDES. Nothing else changes:
 * the director still schedules the same cue ID at the same moment.
 */

import type { CueId } from './cueIds';
import * as crowd from './crowd';
import * as organ from './organ';
import { ahr, burst, chain, filter, gain, noise, osc, pan, shaper, startNoise, thump, type Group, type Kit } from './synth';

/** Produced audio, by cue, relative to the app's base: e.g. { 'bat.crack': 'sfx/bat-crack.mp3' } */
export const SAMPLE_OVERRIDES: Partial<Record<CueId, string>> = {};

export interface CueOpts {
  /** 0–1 loudness */
  gain?: number;
  /** Semitones */
  pitch?: number;
  /** Seconds, for cues that stretch (the tease) */
  duration?: number;
}

export interface Recipe {
  group: Group;
  /** Reverb send, 0–1 */
  reverb: number;
  /** Long cues are faded out when a show is skipped */
  long?: boolean;
  play: (kit: Kit, dest: AudioNode, t: number, opts: Required<Pick<CueOpts, 'gain' | 'pitch'>> & CueOpts) => void;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const semis = (n: number) => Math.pow(2, n / 12);

function diceClack(kit: Kit, dest: AudioNode, t: number, level: number): void {
  burst(kit, dest, t, { freq: rand(2600, 4200), q: 3, peak: 0.5 * level, release: 0.018 });
  thump(kit, dest, t, { from: rand(1000, 1500), to: rand(700, 900), peak: 0.12 * level, release: 0.02, type: 'triangle' });
}

function umpVowel(kit: Kit, dest: AudioNode, t: number, opts: { f0: [number, number]; f1: [number, number]; f2: [number, number]; dur: number; peak: number }): void {
  const { ctx } = kit;
  const src = osc(ctx, 'sawtooth', opts.f0[0]);
  src.frequency.setValueAtTime(opts.f0[0], t);
  src.frequency.linearRampToValueAtTime(opts.f0[1], t + opts.dur);
  const grit = shaper(ctx, 3);
  const a = filter(ctx, 'bandpass', opts.f1[0], 6);
  const b = filter(ctx, 'bandpass', opts.f2[0], 9);
  a.frequency.setValueAtTime(opts.f1[0], t);
  a.frequency.linearRampToValueAtTime(opts.f1[1], t + opts.dur);
  b.frequency.setValueAtTime(opts.f2[0], t);
  b.frequency.linearRampToValueAtTime(opts.f2[1], t + opts.dur);
  const env = gain(ctx);
  ahr(env.gain, t, opts.peak, 0.02, opts.dur * 0.6, opts.dur * 0.4);
  const bg = gain(ctx, 0.7);
  chain(src, grit);
  grit.connect(a);
  grit.connect(b);
  a.connect(env);
  chain(b, bg, env);
  env.connect(dest);
  src.start(t);
  src.stop(t + opts.dur + 0.05);
}

export const RECIPES: Record<CueId, Recipe> = {
  // ---------------- Dice ----------------
  'dice.rattle': {
    group: 'sfx',
    reverb: 0.05,
    play: (kit, dest, t, { gain: g }) => {
      // Dice knocking around a leather cup
      const hits = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < hits; i++) diceClack(kit, dest, t + rand(0, 0.05), g * rand(0.5, 1));
      if (Math.random() < 0.4) burst(kit, dest, t, { type: 'lowpass', freq: 260, peak: 0.25 * g, release: 0.05 });
    },
  },
  'dice.throw': {
    group: 'sfx',
    reverb: 0.1,
    play: (kit, dest, t, { gain: g }) => {
      const { ctx } = kit;
      const src = noise(kit);
      const f = filter(ctx, 'bandpass', 600, 1.5);
      f.frequency.setValueAtTime(600, t);
      f.frequency.exponentialRampToValueAtTime(2600, t + 0.2);
      const env = gain(ctx);
      ahr(env.gain, t, 0.35 * g, 0.03, 0.06, 0.15);
      chain(src, f, env, dest);
      startNoise(src, t, 0.3);
      for (const at of [0.17, 0.26, 0.31, 0.38]) diceClack(kit, dest, t + at + rand(0, 0.02), g * rand(0.5, 0.9));
    },
  },
  'reel.tick': {
    group: 'sfx',
    reverb: 0,
    play: (kit, dest, t, { gain: g, pitch }) => {
      thump(kit, dest, t, { from: 1900 * semis(pitch), to: 1500 * semis(pitch), peak: 0.1 * g, release: 0.012, type: 'square' });
      burst(kit, dest, t, { type: 'highpass', freq: 3500, peak: 0.12 * g, release: 0.008 });
    },
  },
  'reel.stop': {
    group: 'sfx',
    reverb: 0.15,
    play: (kit, dest, t, { gain: g, pitch }) => {
      thump(kit, dest, t, { from: 190 * semis(pitch), to: 60, peak: 0.9 * g, release: 0.13 });
      burst(kit, dest, t, { type: 'lowpass', freq: 900, peak: 0.5 * g, release: 0.05 });
      burst(kit, dest, t + 0.004, { freq: 1300 * semis(pitch), q: 4, peak: 0.4 * g, release: 0.03 });
    },
  },
  'reel.tease': {
    group: 'sfx',
    reverb: 0.2,
    long: true,
    play: (kit, dest, t, { gain: g, duration = 1 }) => {
      const { ctx } = kit;
      const saw = osc(ctx, 'sawtooth', 220);
      saw.frequency.setValueAtTime(220, t);
      saw.frequency.exponentialRampToValueAtTime(700, t + duration);
      const tri = osc(ctx, 'triangle', 440);
      tri.frequency.setValueAtTime(440, t);
      tri.frequency.exponentialRampToValueAtTime(1400, t + duration);
      const lp = filter(ctx, 'lowpass', 1600, 2);
      const env = gain(ctx);
      ahr(env.gain, t, 0.16 * g, duration * 0.85, 0, 0.12);
      const trem = osc(ctx, 'sine', 9);
      const tremDepth = gain(ctx, 0.05 * g);
      chain(trem, tremDepth, env.gain);
      const triG = gain(ctx, 0.5);
      chain(saw, lp, env, dest);
      chain(tri, triG, lp);
      for (const node of [saw, tri, trem]) {
        node.start(t);
        node.stop(t + duration + 0.15);
      }
    },
  },
  'total.pop': {
    group: 'sfx',
    reverb: 0.15,
    play: (kit, dest, t, { gain: g, pitch }) => {
      const f = 523.25 * semis(pitch);
      thump(kit, dest, t, { from: f * 0.75, to: f, peak: 0.3 * g, release: 0.14, type: 'triangle' });
      thump(kit, dest, t + 0.01, { from: f * 1.5, to: f * 2, peak: 0.12 * g, release: 0.1, type: 'sine' });
    },
  },

  // ---------------- Contact ----------------
  'bat.crack': {
    group: 'sfx',
    reverb: 0.3,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { type: 'highpass', freq: 2000, peak: 1 * g, release: 0.006 });
      burst(kit, dest, t, { freq: 2400, q: 8, peak: 0.9 * g, release: 0.07 });
      burst(kit, dest, t, { freq: 3700, q: 10, peak: 0.6 * g, release: 0.05 });
      thump(kit, dest, t, { from: 130, to: 70, peak: 0.6 * g, release: 0.05 });
    },
  },
  'bat.crackBig': {
    group: 'sfx',
    reverb: 0.55,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { type: 'highpass', freq: 1800, peak: 1.2 * g, release: 0.008 });
      burst(kit, dest, t, { freq: 2300, q: 9, peak: 1.1 * g, release: 0.09 });
      burst(kit, dest, t, { freq: 3500, q: 10, peak: 0.7 * g, release: 0.06 });
      burst(kit, dest, t, { freq: 1500, q: 6, peak: 0.5 * g, release: 0.12 });
      thump(kit, dest, t, { from: 150, to: 60, peak: 0.9 * g, release: 0.08 });
      // Echo off the outfield wall
      burst(kit, dest, t + 0.16, { freq: 2300, q: 6, peak: 0.25 * g, release: 0.08 });
    },
  },
  'bat.tock': {
    group: 'sfx',
    reverb: 0.2,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { freq: 900, q: 4, peak: 0.8 * g, release: 0.06 });
      thump(kit, dest, t, { from: 340, to: 200, peak: 0.4 * g, release: 0.05, type: 'triangle' });
    },
  },
  'mitt.pop': {
    group: 'sfx',
    reverb: 0.25,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { type: 'lowpass', freq: 1500, peak: 0.9 * g, release: 0.035 });
      burst(kit, dest, t, { freq: 700, q: 2, peak: 0.5 * g, release: 0.04 });
      thump(kit, dest, t, { from: 170, to: 90, peak: 0.5 * g, release: 0.05 });
    },
  },
  'ump.strike3': {
    group: 'sfx',
    reverb: 0.45,
    play: (kit, dest, t, { gain: g }) => {
      // "Stee—RIKE!": a hiss, a short "ee", then the long bark with a hard k
      burst(kit, dest, t, { type: 'highpass', freq: 4200, peak: 0.25 * g, attack: 0.02, release: 0.07 });
      umpVowel(kit, dest, t + 0.07, { f0: [210, 230], f1: [380, 340], f2: [2300, 2400], dur: 0.12, peak: 0.5 * g });
      umpVowel(kit, dest, t + 0.24, { f0: [205, 150], f1: [760, 420], f2: [1150, 2200], dur: 0.38, peak: 0.85 * g });
      burst(kit, dest, t + 0.63, { type: 'highpass', freq: 2200, peak: 0.35 * g, release: 0.03 });
    },
  },
  'ump.safe': {
    group: 'sfx',
    reverb: 0.45,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { type: 'highpass', freq: 4200, peak: 0.25 * g, attack: 0.03, release: 0.09 });
      umpVowel(kit, dest, t + 0.1, { f0: [190, 140], f1: [750, 680], f2: [1200, 1050], dur: 0.45, peak: 0.75 * g });
    },
  },
  'ball.whoosh': {
    group: 'sfx',
    reverb: 0.3,
    play: (kit, dest, t, { gain: g, duration = 0.5 }) => {
      const { ctx } = kit;
      const src = noise(kit);
      const f = filter(ctx, 'bandpass', 1800, 2.5);
      f.frequency.setValueAtTime(1800, t);
      f.frequency.exponentialRampToValueAtTime(450, t + duration);
      const env = gain(ctx);
      ahr(env.gain, t, 0.35 * g, duration * 0.25, 0, duration * 0.75);
      const p = pan(ctx, -0.4);
      p.pan.linearRampToValueAtTime(0.5, t + duration);
      chain(src, f, env, p, dest);
      startNoise(src, t, duration + 0.05);
    },
  },
  'throw.zip': {
    group: 'sfx',
    reverb: 0.1,
    play: (kit, dest, t, { gain: g }) => {
      const { ctx } = kit;
      const src = noise(kit);
      const f = filter(ctx, 'bandpass', 3200, 3);
      f.frequency.setValueAtTime(3200, t);
      f.frequency.exponentialRampToValueAtTime(1300, t + 0.13);
      const env = gain(ctx);
      ahr(env.gain, t, 0.25 * g, 0.03, 0, 0.11);
      chain(src, f, env, dest);
      startNoise(src, t, 0.16);
    },
  },

  // ---------------- Crowd ----------------
  'crowd.cheer': { group: 'crowd', reverb: 0.25, long: true, play: (kit, dest, t, { gain: g }) => crowd.cheer(kit, dest, t, g) },
  'crowd.roar': { group: 'crowd', reverb: 0.3, long: true, play: (kit, dest, t, { gain: g }) => crowd.roar(kit, dest, t, g) },
  'crowd.groan': { group: 'crowd', reverb: 0.25, long: true, play: (kit, dest, t, { gain: g }) => crowd.groan(kit, dest, t, g) },
  'crowd.ohh': { group: 'crowd', reverb: 0.25, long: true, play: (kit, dest, t, { gain: g }) => crowd.ohh(kit, dest, t, g) },
  'crowd.letsGo': { group: 'crowd', reverb: 0.35, long: true, play: (kit, dest, t, { gain: g }) => crowd.letsGo(kit, dest, t, g) },

  // ---------------- Organ ----------------
  'organ.playBall': { group: 'music', reverb: 0.45, long: true, play: (kit, dest, t, { gain: g }) => void organ.playBall(kit, dest, t, g) },
  'organ.charge': {
    group: 'music',
    reverb: 0.4,
    long: true,
    play: (kit, dest, t, { gain: g }) => {
      const end = organ.charge(kit, dest, t, g);
      crowd.chargeShout(kit, dest, end - 0.62, g * 0.8);
    },
  },
  'organ.stab': { group: 'music', reverb: 0.4, play: (kit, dest, t, { gain: g }) => void organ.stab(kit, dest, t, g) },
  'organ.walkup': { group: 'music', reverb: 0.4, play: (kit, dest, t, { gain: g }) => void organ.walkup(kit, dest, t, g) },
  'organ.climb': { group: 'music', reverb: 0.4, long: true, play: (kit, dest, t, { gain: g }) => void organ.climb(kit, dest, t, g) },
  'organ.womp': { group: 'music', reverb: 0.4, long: true, play: (kit, dest, t, { gain: g }) => void organ.womp(kit, dest, t, g) },
  'organ.stretch': { group: 'music', reverb: 0.45, long: true, play: (kit, dest, t, { gain: g }) => void organ.stretch(kit, dest, t, g) },
  'organ.inning': { group: 'music', reverb: 0.4, long: true, play: (kit, dest, t, { gain: g }) => void organ.inningFill(kit, dest, t, g) },
  'organ.victory': { group: 'music', reverb: 0.45, long: true, play: (kit, dest, t, { gain: g }) => void organ.victory(kit, dest, t, g) },

  // ---------------- Big moments ----------------
  'horn.homer': {
    group: 'sfx',
    reverb: 0.55,
    long: true,
    play: (kit, dest, t, { gain: g }) => {
      // A ship's horn tuned to a G major chord
      const { ctx } = kit;
      const lp = filter(ctx, 'lowpass', 300, 1.2);
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.linearRampToValueAtTime(950, t + 0.3);
      lp.frequency.setValueAtTime(950, t + 1.3);
      lp.frequency.linearRampToValueAtTime(400, t + 1.9);
      const env = gain(ctx);
      ahr(env.gain, t, 0.5 * g, 0.18, 1.2, 0.6);
      chain(lp, shaper(ctx, 1.5), env, dest);
      for (const f of [98, 123.47, 146.83, 196]) {
        for (const detune of [-6, 6]) {
          const o = osc(ctx, 'sawtooth', f);
          o.detune.value = detune;
          const og = gain(ctx, 0.18);
          chain(o, og, lp);
          o.start(t);
          o.stop(t + 2.1);
        }
      }
    },
  },
  fireworks: {
    group: 'sfx',
    reverb: 0.55,
    long: true,
    play: (kit, dest, t, { gain: g }) => {
      const { ctx } = kit;
      const shots = 5 + Math.round(g * 4);
      for (let i = 0; i < shots; i++) {
        const at = t + i * rand(0.22, 0.42);
        const side = rand(-0.8, 0.8);
        // Launch whistle
        const w = osc(ctx, 'sine', 900);
        w.frequency.setValueAtTime(900, at);
        w.frequency.exponentialRampToValueAtTime(2600, at + 0.32);
        const wg = gain(ctx);
        ahr(wg.gain, at, 0.04 * g, 0.05, 0.2, 0.08);
        chain(w, wg, pan(ctx, side), dest);
        w.start(at);
        w.stop(at + 0.4);
        // Boom
        const boom = at + 0.36;
        burst(kit, dest, boom, { type: 'lowpass', freq: 500, peak: 0.8 * g, release: 0.55, panTo: side });
        thump(kit, dest, boom, { from: 90, to: 40, peak: 0.6 * g, release: 0.35 });
        // Crackle
        for (let c = 0; c < 14; c++) {
          burst(kit, dest, boom + 0.12 + rand(0, 0.6), { type: 'highpass', freq: 3000, peak: rand(0.05, 0.18) * g, release: 0.01, panTo: side + rand(-0.3, 0.3) });
        }
      }
    },
  },

  // ---------------- Pay-out ----------------
  'chime.run': {
    group: 'sfx',
    reverb: 0.35,
    play: (kit, dest, t, { gain: g, pitch }) => {
      const { ctx } = kit;
      const f = 1046.5 * semis(pitch);
      for (const [mult, level, decay] of [
        [1, 1, 1.1],
        [2.76, 0.35, 0.6],
        [5.4, 0.14, 0.3],
      ] as const) {
        const o = osc(ctx, 'sine', f * mult);
        const og = gain(ctx);
        ahr(og.gain, t, 0.22 * g * level, 0.003, 0, decay);
        chain(o, og, dest);
        o.start(t);
        o.stop(t + decay + 0.05);
      }
      // Coin shimmer
      for (let i = 0; i < 3; i++) {
        const s = osc(ctx, 'sine', rand(4200, 6200));
        const sg = gain(ctx);
        ahr(sg.gain, t + i * 0.03, 0.05 * g, 0.002, 0, 0.08);
        chain(s, sg, dest);
        s.start(t + i * 0.03);
        s.stop(t + i * 0.03 + 0.1);
      }
    },
  },
  'score.flip': {
    group: 'sfx',
    reverb: 0.1,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { freq: 3000, q: 3, peak: 0.4 * g, release: 0.01 });
      burst(kit, dest, t + 0.035, { freq: 1800, q: 3, peak: 0.55 * g, release: 0.025 });
      thump(kit, dest, t + 0.035, { from: 240, to: 150, peak: 0.35 * g, release: 0.03, type: 'triangle' });
    },
  },
  'stamp.thud': {
    group: 'sfx',
    reverb: 0.2,
    play: (kit, dest, t, { gain: g }) => {
      burst(kit, dest, t, { type: 'lowpass', freq: 320, peak: 0.7 * g, release: 0.09 });
      thump(kit, dest, t, { from: 95, to: 50, peak: 0.6 * g, release: 0.12 });
    },
  },
  heartbeat: {
    group: 'sfx',
    reverb: 0.05,
    play: (kit, dest, t, { gain: g }) => {
      thump(kit, dest, t, { from: 70, to: 45, peak: 0.7 * g, release: 0.12 });
      thump(kit, dest, t + 0.19, { from: 62, to: 42, peak: 0.5 * g, release: 0.14 });
    },
  },

  // ---------------- UI ----------------
  'ui.tap': {
    group: 'sfx',
    reverb: 0,
    play: (kit, dest, t, { gain: g }) => thump(kit, dest, t, { from: 1300, to: 900, peak: 0.12 * g, release: 0.02, type: 'triangle' }),
  },
};

