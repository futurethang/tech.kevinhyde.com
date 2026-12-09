/**
 * The audio engine: one AudioContext, three buses (sfx, crowd, music) into a
 * compressor, a shared stadium reverb, ducking, and the crowd bed.
 *
 * Browsers only allow audio after a user gesture, so nothing is created until
 * unlock() is called from a tap (GAME-FEEL R3).
 */

import { CrowdBed } from './crowd';
import type { CueId } from './cueIds';
import { RECIPES, SAMPLE_OVERRIDES, type CueOpts } from './cues';
import { chain, gain, makeImpulse, makePink, makeWhite, type Group, type Kit } from './synth';

export type SoundMode = 'all' | 'sfx' | 'off';

interface ActiveVoice {
  out: GainNode;
  long: boolean;
  until: number;
}

const BUS_LEVEL: Record<Group, number> = { sfx: 0.9, crowd: 0.75, music: 0.7 };

class AudioEngine {
  private ctx: AudioContext | null = null;
  private kit: Kit | null = null;
  private master: GainNode | null = null;
  private buses: Partial<Record<Group, GainNode>> = {};
  private reverbIn: GainNode | null = null;
  private bed: CrowdBed | null = null;
  private samples = new Map<CueId, AudioBuffer>();
  private active = new Set<ActiveVoice>();
  private mode: SoundMode = 'all';
  private bedWanted = false;
  private bedLevel = 0.2;
  private duckDepth = 1;

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  get soundMode(): SoundMode {
    return this.mode;
  }

  /** Call from a user gesture. Safe to call often. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!this.ctx) {
      try {
        this.ctx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.build(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.bedWanted && !this.bed) this.startBed();
  }

  private build(ctx: AudioContext): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master = gain(ctx, this.mode === 'off' ? 0 : 0.9);
    chain(comp, this.master, ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(ctx);
    this.reverbIn = gain(ctx, 0.55);
    chain(this.reverbIn, reverb, comp);

    for (const group of ['sfx', 'crowd', 'music'] as Group[]) {
      const bus = gain(ctx, BUS_LEVEL[group]);
      bus.connect(comp);
      this.buses[group] = bus;
    }

    this.kit = {
      ctx,
      white: makeWhite(ctx),
      pink: makePink(ctx),
      out: (group, reverbSend = 0) => {
        const out = gain(ctx, 1);
        out.connect(this.buses[group]!);
        if (reverbSend > 0 && this.reverbIn) {
          const send = gain(ctx, reverbSend);
          chain(out, send, this.reverbIn);
        }
        return out;
      },
    };
    void this.loadSamples(ctx);
  }

  private async loadSamples(ctx: AudioContext): Promise<void> {
    for (const [cue, url] of Object.entries(SAMPLE_OVERRIDES) as [CueId, string][]) {
      try {
        const src = /^(https?:)?\//.test(url) ? url : `${import.meta.env.BASE_URL}${url}`;
        const res = await fetch(src);
        this.samples.set(cue, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch (err) {
        console.warn(`Sample for ${cue} failed to load; using the placeholder`, err);
      }
    }
  }

  setMode(mode: SoundMode): void {
    this.mode = mode;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(mode === 'off' ? 0 : 0.9, this.ctx.currentTime, 0.05);
    }
  }

  /**
   * Play a cue `delayMs` from now. Returns nothing: cues are fire and forget,
   * and skip() fades the long ones.
   */
  play(cue: CueId, opts: CueOpts = {}, delayMs = 0): void {
    if (this.mode === 'off' || !this.ctx || !this.kit) return;
    const recipe = RECIPES[cue];
    if (!recipe) return;
    const t = this.ctx.currentTime + Math.max(0, delayMs) / 1000 + 0.005;
    const out = this.kit.out(recipe.group, recipe.reverb);
    const voice: ActiveVoice = { out, long: !!recipe.long, until: t + 8 };
    this.active.add(voice);
    setTimeout(() => {
      this.active.delete(voice);
      out.disconnect();
    }, delayMs + 9000);

    const sample = this.samples.get(cue);
    if (sample) {
      const src = this.ctx.createBufferSource();
      src.buffer = sample;
      src.playbackRate.value = Math.pow(2, (opts.pitch ?? 0) / 12);
      const g = gain(this.ctx, opts.gain ?? 1);
      chain(src, g, out);
      src.start(t);
      return;
    }
    try {
      recipe.play(this.kit, out, t, { gain: opts.gain ?? 1, pitch: opts.pitch ?? 0, duration: opts.duration });
    } catch (err) {
      console.warn(`Cue ${cue} failed`, err);
    }
  }

  /** Fade out everything long (crowd swells, organ, fireworks): a show was skipped */
  cutLong(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of this.active) {
      if (voice.long) voice.out.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  /** Pull the crowd and music down while something must be heard (the announcer) */
  duck(depth = 0.45): void {
    this.duckDepth = depth;
    this.applyDuck();
  }

  unduck(): void {
    this.duckDepth = 1;
    this.applyDuck();
  }

  private applyDuck(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.buses.crowd?.gain.setTargetAtTime(BUS_LEVEL.crowd * this.duckDepth, now, 0.08);
    this.buses.music?.gain.setTargetAtTime(BUS_LEVEL.music * Math.min(1, this.duckDepth + 0.25), now, 0.08);
  }

  /** The ambient crowd, on for the length of a game */
  startBed(level = this.bedLevel): void {
    this.bedWanted = true;
    this.bedLevel = level;
    if (!this.kit || this.bed) return;
    this.bed = new CrowdBed(this.kit, this.buses.crowd!);
    this.bed.setIntensity(level);
  }

  setBed(level: number): void {
    this.bedLevel = level;
    this.bed?.setIntensity(level);
  }

  stopBed(): void {
    this.bedWanted = false;
    this.bed?.stop();
    this.bed = null;
  }
}

export const audio = new AudioEngine();
