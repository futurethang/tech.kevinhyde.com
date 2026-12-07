/**
 * Web Audio building blocks for the placeholder cues: noise, envelopes,
 * filters. Everything is scheduled on the AudioContext clock.
 */

export type Group = 'sfx' | 'crowd' | 'music';

export interface Kit {
  ctx: AudioContext;
  /** Where a cue's voice should plug in; the engine routes it to a bus and the reverb */
  out: (group: Group, reverb?: number) => GainNode;
  white: AudioBuffer;
  pink: AudioBuffer;
}

export function makeWhite(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Paul Kellet's pink noise: warmer, crowd-like */
export function makePink(ctx: BaseAudioContext, seconds = 4): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}

/** A stadium-sized impulse response: decaying noise with a few early reflections */
export function makeImpulse(ctx: BaseAudioContext, seconds = 2.4, decay = 3): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    // Slapback off the upper deck
    for (const ms of [83, 141, 197]) {
      const at = Math.floor((ms / 1000) * ctx.sampleRate) + c * 37;
      if (at < length) data[at] += 0.6 * (c ? 0.8 : 1);
    }
  }
  return buffer;
}

export function noise(kit: Kit, kind: 'white' | 'pink' = 'white', loop = false): AudioBufferSourceNode {
  const src = kit.ctx.createBufferSource();
  src.buffer = kind === 'white' ? kit.white : kit.pink;
  src.loop = loop;
  return src;
}

/** Start a noise source at a random point in the buffer so repeats don't phase */
export function startNoise(src: AudioBufferSourceNode, t: number, duration: number): void {
  const len = src.buffer?.duration ?? 1;
  const offset = Math.random() * Math.max(0, len - duration - 0.01);
  src.start(t, offset);
  src.stop(t + duration + 0.05);
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

export function gain(ctx: BaseAudioContext, value = 0): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

export function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  return o;
}

export function pan(ctx: BaseAudioContext, value: number): StereoPannerNode {
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, value));
  return p;
}

/** Chain nodes left to right and return the last; the last may be a param (for LFOs) */
export function chain<T extends AudioNode | AudioParam>(...nodes: [...AudioNode[], T]): T {
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i] as AudioNode;
    const to = nodes[i + 1];
    if (to instanceof AudioNode) from.connect(to);
    else from.connect(to as AudioParam);
  }
  return nodes[nodes.length - 1] as T;
}

/**
 * Attack / hold / exponential release envelope on a gain param. Returns the
 * time it's silent again.
 */
export function ahr(param: AudioParam, t: number, peak: number, attack: number, hold: number, release: number): number {
  param.cancelScheduledValues(t);
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(Math.max(0.0001, peak), t + attack);
  param.setValueAtTime(Math.max(0.0001, peak), t + attack + hold);
  param.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  return t + attack + hold + release;
}

/** A filtered noise burst: the workhorse for cracks, pops, claps and thuds */
export function burst(
  kit: Kit,
  dest: AudioNode,
  t: number,
  opts: { type?: BiquadFilterType; freq: number; q?: number; peak: number; attack?: number; hold?: number; release: number; kind?: 'white' | 'pink'; panTo?: number }
): void {
  const { ctx } = kit;
  const src = noise(kit, opts.kind ?? 'white');
  const f = filter(ctx, opts.type ?? 'bandpass', opts.freq, opts.q ?? 1);
  const g = gain(ctx);
  const end = ahr(g.gain, t, opts.peak, opts.attack ?? 0.001, opts.hold ?? 0, opts.release);
  if (opts.panTo !== undefined) chain(src, f, g, pan(ctx, opts.panTo), dest);
  else chain(src, f, g, dest);
  startNoise(src, t, end - t);
}

/** A pitched blip with an exponential pitch drop: thumps, clunks, kicks */
export function thump(kit: Kit, dest: AudioNode, t: number, opts: { from: number; to: number; peak: number; release: number; type?: OscillatorType }): void {
  const { ctx } = kit;
  const o = osc(ctx, opts.type ?? 'sine', opts.from);
  o.frequency.setValueAtTime(opts.from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + opts.release);
  const g = gain(ctx);
  const end = ahr(g.gain, t, opts.peak, 0.002, 0, opts.release);
  chain(o, g, dest);
  o.start(t);
  o.stop(end + 0.02);
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Soft clipper, for a little grit on the umpire and the horn */
export function shaper(ctx: BaseAudioContext, amount = 2): WaveShaperNode {
  const ws = ctx.createWaveShaper();
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(amount * x) / Math.tanh(amount);
  }
  ws.curve = curve;
  return ws;
}
