/**
 * The crowd: an ambient bed that never stops during a game, and the one-shot
 * reactions (cheer, roar, groan, "ohh", the "Let's go!" chant).
 *
 * A crowd is built from three layers: filtered pink noise for the body,
 * a swarm of buzzy voices through vowel formants for the "yeah"/"aww", and
 * scattered hand claps and whistles for texture.
 */

import { ahr, burst, chain, filter, gain, noise, osc, pan, startNoise, type Kit } from './synth';

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Many people shouting the same vowel: detuned saws through two formant filters */
export function swarm(
  kit: Kit,
  dest: AudioNode,
  t: number,
  opts: {
    voices: number;
    base: number;
    spread?: number;
    /** Pitch multiplier at the end of the shout */
    glideTo?: number;
    formants: [number, number];
    formantsTo?: [number, number];
    attack: number;
    hold: number;
    release: number;
    peak: number;
  }
): void {
  const { ctx } = kit;
  const dur = opts.attack + opts.hold + opts.release;
  const sum = gain(ctx, 1);
  const f1 = filter(ctx, 'bandpass', opts.formants[0], 5);
  const f2 = filter(ctx, 'bandpass', opts.formants[1], 7);
  if (opts.formantsTo) {
    f1.frequency.setValueAtTime(opts.formants[0], t);
    f1.frequency.linearRampToValueAtTime(opts.formantsTo[0], t + dur * 0.8);
    f2.frequency.setValueAtTime(opts.formants[1], t);
    f2.frequency.linearRampToValueAtTime(opts.formantsTo[1], t + dur * 0.8);
  }
  const f2g = gain(ctx, 0.6);
  const env = gain(ctx);
  ahr(env.gain, t, opts.peak, opts.attack, opts.hold, opts.release);
  sum.connect(f1);
  sum.connect(f2);
  f1.connect(env);
  chain(f2, f2g, env);
  env.connect(dest);

  for (let i = 0; i < opts.voices; i++) {
    const start = t + rand(0, opts.attack * 0.6);
    const f = opts.base * (1 + rand(-(opts.spread ?? 0.35), opts.spread ?? 0.35));
    const o = osc(ctx, 'sawtooth', f);
    o.frequency.setValueAtTime(f, start);
    if (opts.glideTo) o.frequency.linearRampToValueAtTime(f * opts.glideTo, t + dur);
    // Each voice wobbles a little on its own
    const lfo = osc(ctx, 'sine', rand(4, 7));
    const lfoGain = gain(ctx, f * 0.02);
    chain(lfo, lfoGain, o.frequency);
    const v = gain(ctx, 1 / opts.voices);
    chain(o, v, pan(ctx, rand(-0.8, 0.8)), sum);
    o.start(start);
    lfo.start(start);
    o.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }
}

export function claps(kit: Kit, dest: AudioNode, t: number, count: number, spread: number, peak: number): void {
  for (let i = 0; i < count; i++) {
    burst(kit, dest, t + rand(0, spread), {
      freq: rand(1000, 2200),
      q: 1.4,
      peak: peak * rand(0.4, 1),
      release: rand(0.03, 0.07),
      panTo: rand(-0.9, 0.9),
    });
  }
}

/** One clap from a whole section: a tight cluster, for chants */
function sectionClap(kit: Kit, dest: AudioNode, t: number, peak: number): void {
  for (let i = 0; i < 22; i++) {
    burst(kit, dest, t + rand(-0.02, 0.03), { freq: rand(1100, 2000), q: 1.3, peak: peak * rand(0.3, 0.8), release: rand(0.03, 0.06), panTo: rand(-1, 1) });
  }
}

export function whistle(kit: Kit, dest: AudioNode, t: number, peak: number): void {
  const { ctx } = kit;
  const f = rand(2300, 3100);
  const dur = rand(0.25, 0.55);
  const o = osc(ctx, 'sine', f);
  o.frequency.setValueAtTime(f * 0.85, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
  o.frequency.setValueAtTime(f, t + dur * 0.6);
  o.frequency.exponentialRampToValueAtTime(f * rand(0.9, 1.15), t + dur);
  const g = gain(ctx);
  ahr(g.gain, t, peak, 0.02, dur * 0.6, dur * 0.4);
  chain(o, g, pan(ctx, rand(-0.7, 0.7)), dest);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** The body of a crowd reaction: wide pink noise with its own envelope */
function body(kit: Kit, dest: AudioNode, t: number, opts: { lo: number; hi: number; peak: number; attack: number; hold: number; release: number; sweep?: [number, number] }): void {
  const { ctx } = kit;
  for (const side of [-0.6, 0.6]) {
    const src = noise(kit, 'pink');
    const hp = filter(ctx, 'highpass', opts.lo, 0.5);
    const lp = filter(ctx, 'lowpass', opts.hi, 0.5);
    if (opts.sweep) {
      lp.frequency.setValueAtTime(opts.sweep[0], t);
      lp.frequency.linearRampToValueAtTime(opts.sweep[1], t + opts.attack + opts.hold + opts.release);
    }
    const g = gain(ctx);
    const end = ahr(g.gain, t, opts.peak, opts.attack, opts.hold, opts.release);
    chain(src, hp, lp, g, pan(ctx, side), dest);
    startNoise(src, t, end - t);
  }
}

export function cheer(kit: Kit, dest: AudioNode, t: number, level = 1): void {
  body(kit, dest, t, { lo: 300, hi: 2600, peak: 0.55 * level, attack: 0.12, hold: 0.35, release: 1.3 });
  swarm(kit, dest, t, { voices: 10, base: 300, formants: [750, 1750], attack: 0.1, hold: 0.3, release: 1.0, peak: 0.5 * level, glideTo: 0.92 });
  claps(kit, dest, t + 0.1, Math.round(16 * level), 1.3, 0.35 * level);
  whistle(kit, dest, t + rand(0.1, 0.5), 0.05 * level);
}

export function roar(kit: Kit, dest: AudioNode, t: number, level = 1): void {
  body(kit, dest, t, { lo: 120, hi: 3200, peak: 0.8 * level, attack: 0.25, hold: 1.4, release: 2.4, sweep: [1500, 3200] });
  body(kit, dest, t, { lo: 40, hi: 320, peak: 0.35 * level, attack: 0.3, hold: 1.2, release: 2 });
  swarm(kit, dest, t, { voices: 16, base: 320, formants: [800, 1800], attack: 0.2, hold: 1.2, release: 1.8, peak: 0.6 * level, glideTo: 1.05 });
  claps(kit, dest, t + 0.2, Math.round(60 * level), 3.2, 0.32 * level);
  for (let i = 0; i < 4; i++) whistle(kit, dest, t + rand(0.2, 2.2), 0.06 * level);
}

export function groan(kit: Kit, dest: AudioNode, t: number, level = 1): void {
  body(kit, dest, t, { lo: 150, hi: 900, peak: 0.4 * level, attack: 0.15, hold: 0.2, release: 1.1, sweep: [1100, 450] });
  swarm(kit, dest, t, { voices: 12, base: 230, formants: [700, 1100], formantsTo: [520, 850], attack: 0.15, hold: 0.25, release: 1, peak: 0.55 * level, glideTo: 0.72 });
}

export function ohh(kit: Kit, dest: AudioNode, t: number, level = 1): void {
  // Rises as the ball carries, then breaks
  body(kit, dest, t, { lo: 200, hi: 1400, peak: 0.35 * level, attack: 0.5, hold: 0.1, release: 0.7, sweep: [700, 1400] });
  swarm(kit, dest, t, { voices: 12, base: 210, formants: [420, 820], formantsTo: [520, 980], attack: 0.5, hold: 0.15, release: 0.7, peak: 0.6 * level, glideTo: 1.45 });
}

/** "Let's go Yan-kees!" then the clap: two claps, three claps */
export function letsGo(kit: Kit, dest: AudioNode, t: number, level = 1): void {
  const syllables: [number, [number, number], number][] = [
    [0, [600, 1800], 0.18],
    [0.3, [450, 850], 0.22],
    [0.62, [550, 1850], 0.16],
    [0.88, [380, 2200], 0.3],
  ];
  for (const [at, formants, len] of syllables) {
    swarm(kit, dest, t + at, { voices: 14, base: 260, spread: 0.2, formants, attack: 0.03, hold: len, release: 0.12, peak: 0.55 * level });
  }
  for (const at of [1.35, 1.65, 2.05, 2.25, 2.45]) sectionClap(kit, dest, t + at, 0.5 * level);
}

/** "CHARGE!" shouted after the organ */
export function chargeShout(kit: Kit, dest: AudioNode, t: number, level = 1): void {
  swarm(kit, dest, t, { voices: 18, base: 280, spread: 0.25, formants: [780, 1300], formantsTo: [700, 1900], attack: 0.04, hold: 0.35, release: 0.5, peak: 0.75 * level });
  body(kit, dest, t, { lo: 300, hi: 2400, peak: 0.4 * level, attack: 0.05, hold: 0.3, release: 0.9 });
}

/**
 * The ambient bed: a murmuring crowd whose size follows the game's tension
 * and the crowd meter. Runs until stopped.
 */
export class CrowdBed {
  private kit: Kit;
  private src: AudioBufferSourceNode;
  private lp: BiquadFilterNode;
  private level: GainNode;
  private lfos: OscillatorNode[] = [];
  private texture: ReturnType<typeof setTimeout> | null = null;
  private intensity = 0.2;
  private dest: AudioNode;

  constructor(kit: Kit, dest: AudioNode) {
    this.kit = kit;
    this.dest = dest;
    const { ctx } = kit;
    this.src = noise(kit, 'pink', true);
    const hp = filter(ctx, 'highpass', 180, 0.5);
    this.lp = filter(ctx, 'lowpass', 1400, 0.4);
    const murmur = gain(ctx, 0.75);
    this.level = gain(ctx, 0);
    chain(this.src, hp, this.lp, murmur, this.level, dest);

    // Slow surges in the murmur, like a crowd talking among itself
    for (const [rate, depth] of [
      [0.13, 0.18],
      [0.31, 0.1],
      [0.07, 0.12],
    ]) {
      const lfo = osc(ctx, 'sine', rate);
      const g = gain(ctx, depth);
      chain(lfo, g, murmur.gain);
      lfo.start();
      this.lfos.push(lfo);
    }
    this.src.start();
    this.setIntensity(this.intensity, 1.5);
    this.scheduleTexture();
  }

  /** 0 a quiet early inning, 1 the whole park on its feet */
  setIntensity(value: number, seconds = 1.2): void {
    this.intensity = Math.max(0, Math.min(1, value));
    const now = this.kit.ctx.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setTargetAtTime(0.05 + this.intensity * 0.22, now, seconds / 3);
    this.lp.frequency.setTargetAtTime(1100 + this.intensity * 2200, now, seconds / 3);
  }

  private scheduleTexture(): void {
    const wait = 2600 - this.intensity * 1800 + Math.random() * 1500;
    this.texture = setTimeout(() => {
      const t = this.kit.ctx.currentTime + 0.05;
      const roll = Math.random();
      if (roll < 0.45) claps(this.kit, this.dest, t, 3 + Math.round(this.intensity * 10), 0.8, 0.12 + this.intensity * 0.12);
      else if (roll < 0.7) whistle(this.kit, this.dest, t, 0.025 + this.intensity * 0.03);
      else if (this.intensity > 0.6) swarm(this.kit, this.dest, t, { voices: 6, base: 280, formants: [700, 1600], attack: 0.2, hold: 0.2, release: 0.6, peak: 0.12 * this.intensity });
      this.scheduleTexture();
    }, wait);
  }

  stop(): void {
    if (this.texture) clearTimeout(this.texture);
    const now = this.kit.ctx.currentTime;
    this.level.gain.setTargetAtTime(0, now, 0.3);
    setTimeout(() => {
      try {
        this.src.stop();
        this.lfos.forEach((l) => l.stop());
      } catch {
        // already stopped
      }
    }, 1500);
  }
}
