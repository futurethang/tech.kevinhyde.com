/**
 * The show runner: plays each planned show on a timeline and holds what the
 * screen shows while it does (GAME-FEEL §1).
 *
 * The game store keeps the server's truth. This store keeps the *display*:
 * the state the field and scoreboard show, which lags the truth during a show
 * and snaps back to it when the show settles or is skipped (GAME-FEEL H2).
 */

import { create } from 'zustand';
import type { GameState, Grade, PlayManager, PointEvent } from '../types';
import type { RollResultEvent } from '../types/contracts/index.js';
import { audio } from './audio/engine';
import { basesAfter } from './bases';
import { BUMPER_MS, DIE_LOCK_GAP_MS, diceCallout, isFirstPitch, MIN_SPIN_MS, OPENER_MS, openerBumper, PENTATONIC, planShow, type BatterLine } from './director';
import { buzz, HAPTIC } from './haptics';
import { fxTimeScale, prefersReducedMotion } from './settings';
import { tensionFor } from './tension';
import { PACE_SCALE, type Bumper, type Pace, type Show, type Side, type Tier } from './types';
import { hush, speak } from './voice';
import { walkUpCall } from './commentary';

export type Phase = 'idle' | 'windup' | 'spin' | 'stop' | 'reveal' | 'bumper';

export interface DiceView {
  faces: [number, number];
  spinning: [boolean, boolean];
  /** Die 2 is slowing down for this long */
  teaseMs: number | null;
  /** Shown once both dice lock */
  total: number | null;
  /** "Snake eyes!", "Boxcars!", "Doubles!": a pair on the dice */
  callout: string | null;
  /** Your roll: the dice are thrown big onto the field */
  stage: boolean;
  /** Increments every roll and every lock, to replay landing animations */
  rollKey: number;
  lockKeys: [number, number];
}

export interface Stamp {
  key: string;
  headline: string;
  subline: string | null;
  ink: string;
  tier: Tier;
  good: boolean;
  /** The show is over; the stamp stays, quietly */
  settled: boolean;
}

export interface Burst {
  key: number;
  tier: Tier;
  confetti: number;
  shake: Show['shake'];
  flash: string | null;
  fireworks: boolean;
}

export interface RunToken {
  id: string;
  side: Side;
  good: boolean;
}

export interface CallEntry {
  id: string;
  text: string;
  inning: number;
  top: boolean;
  good: boolean;
  tier: Tier;
  /** How the manager's call on this play was graded */
  callGrade?: Grade;
}

/** The points a play paid, shown as it lands (never before: GAME-FEEL H2) */
export interface PointPop {
  key: string;
  events: PointEvent[];
}

export interface Highlight {
  text: string;
  headline: string;
  tier: Tier;
  inning: number;
  top: boolean;
}

interface ShowStore {
  phase: Phase;
  busy: boolean;
  dice: DiceView;
  display: GameState | null;
  current: Show | null;
  stamp: Stamp | null;
  burst: Burst | null;
  bumper: Bumper | null;
  bumperMs: number;
  tokens: RunToken[];
  calls: CallEntry[];
  /** Crowd noise meter, 0–100 (GAME-FEEL H4: never changes the odds) */
  hype: number;
  /** Your batters on base in a row this half-inning */
  rally: number;
  lines: Record<string, BatterLine>;
  highlights: Highlight[];
  /** Manager points as shown: they follow the show, like the scoreboard */
  points: number;
  pop: PointPop | null;
  /** The viewer's best moment, for the final screen */
  viewerSide: Side;
  teamNames: [string, string];

  init: (opts: {
    state: GameState | null;
    viewerSide: Side;
    teamNames: [string, string];
    batterFor?: (state: GameState) => string | null;
    /** The line over "Play ball!" on the opener, e.g. the pennant-chase stage */
    billing?: string;
    points?: number;
  }) => void;
  syncDisplay: (state: GameState | null) => void;
  /** Between shows, the points follow the truth */
  syncPoints: (points: number) => void;
  windup: () => void;
  launch: (pace: Pace) => void;
  abort: () => void;
  enqueue: (result: RollResultEvent) => void;
  /** The first pitch: the "Play ball!" card, fanfare and call. init runs it for a new game. */
  playBall: () => void;
  skip: () => void;
  reset: () => void;
}

// ---------------------------------------------------------------------------
// Timeline plumbing (module scope: one show runs at a time)
// ---------------------------------------------------------------------------

let timers: ReturnType<typeof setTimeout>[] = [];
let rattleTimer: ReturnType<typeof setInterval> | null = null;
let spinTickTimer: ReturnType<typeof setInterval> | null = null;
let windupStart = 0;
let spinStart = 0;
let pendingPace: Pace | null = null;
let queue: Show[] = [];
let tail: GameState | null = null;
let running = false;
/** The show whose reels are spinning, before its reveal makes it `current` */
let onDeck: Show | null = null;
/** The field was tapped while the reels waited on the server: skip once it answers */
let skipPending = false;
let batterFor: ((state: GameState) => string | null) | null = null;
let billing: string | null = null;

/** Read once: the automation clock (GAME-FEEL §10), 1 for every player */
const TIME_SCALE = fxTimeScale();

function at(ms: number, fn: () => void): void {
  timers.push(setTimeout(fn, Math.max(0, ms * TIME_SCALE)));
}

function clearTimers(): void {
  timers.forEach(clearTimeout);
  timers = [];
}

function stopRattle(): void {
  if (rattleTimer) clearInterval(rattleTimer);
  rattleTimer = null;
}

function stopSpinTicks(): void {
  if (spinTickTimer) clearInterval(spinTickTimer);
  spinTickTimer = null;
}

const HYPE_GAIN = [6, 12, 22, 40, 100];
const HYPE_LOSS = [2, 4, 8, 14, 20];

const initialDice: DiceView = {
  faces: [6, 6],
  spinning: [false, false],
  teaseMs: null,
  total: null,
  callout: null,
  stage: false,
  rollKey: 0,
  lockKeys: [0, 0],
};

/** Crowd bed level from the tension and the meter */
function bedLevel(state: GameState | null, hype: number): number {
  const tension = tensionFor(state).level;
  return Math.min(1, 0.12 + tension * 0.13 + (hype / 100) * 0.4);
}

/** Add a run to a display state, as the runner crosses the plate */
function withRun(state: GameState, side: Side, inning: number): GameState {
  const scores: [number, number] = [...state.scores];
  scores[side] += 1;
  const inningScores = (state.inningScores ?? []).map((pair) => [...pair] as [number, number]);
  while (inningScores.length < inning) inningScores.push([0, 0]);
  inningScores[inning - 1][side] += 1;
  return { ...state, scores, inningScores };
}

export const useShowStore = create<ShowStore>((set, get) => {
  function applyStats(show: Show): void {
    const { lines, hype, rally, calls, highlights } = get();
    const name = show.batterName;
    const line = lines[name] ?? { ab: 0, h: 0, hr: 0 };
    const isHit = ['single', 'double', 'triple', 'homeRun'].includes(show.outcome);
    const nextLine: BatterLine = {
      side: show.battingSide,
      ab: line.ab + (show.outcome === 'walk' ? 0 : 1),
      h: line.h + (isHit ? 1 : 0),
      hr: line.hr + (show.outcome === 'homeRun' ? 1 : 0),
    };
    const positive = show.outcome === 'walk' || isHit;
    const nextRally = show.perspective === 'offense' ? (positive ? rally + 1 : 0) : rally;
    const nextHype = Math.max(0, Math.min(100, show.good ? hype + HYPE_GAIN[show.tier] : hype - HYPE_LOSS[show.tier]));
    const call: CallEntry = {
      id: show.id,
      text: show.call,
      inning: show.prev.inning,
      top: show.prev.isTopOfInning,
      good: show.good,
      tier: show.tier,
      callGrade: show.manager?.call?.grade,
    };
    const paid = show.manager?.events.filter((event) => event.points > 0) ?? [];
    const nextHighlights =
      show.good && show.perspective === 'offense' && show.tier >= 2
        ? [...highlights, { text: show.call, headline: show.headline, tier: show.tier, inning: show.prev.inning, top: show.prev.isTopOfInning }]
        : highlights;
    set({
      lines: { ...lines, [name]: nextLine },
      rally: show.halfInningEnded ? 0 : nextRally,
      hype: nextHype,
      calls: [call, ...calls.filter((c) => c.id !== call.id)].slice(0, 12),
      highlights: nextHighlights,
      points: get().points + (show.manager?.points ?? 0),
      pop: paid.length ? { key: show.id, events: paid } : get().pop,
    });
  }

  function settleDisplay(show: Show): void {
    set({ display: show.next });
    tail = queue.length ? tail : show.next;
  }

  /** Spin the reels now (an opponent's roll that arrived on its own) */
  function startSpin(pace: Pace, stage: boolean): void {
    spinStart = performance.now();
    const { dice } = get();
    set({
      phase: 'spin',
      busy: true,
      dice: { ...dice, spinning: [true, true], teaseMs: null, total: null, callout: null, stage, rollKey: dice.rollKey + 1 },
      // The last play's stamp leaves as the dice fly: one thing is biggest (P3)
      stamp: null,
    });
    stopSpinTicks();
    const scale = PACE_SCALE[pace];
    spinTickTimer = setInterval(() => audio.play('reel.tick', { gain: 0.35 }), Math.max(45, 75 * scale));
  }

  function runNext(): void {
    const show = queue.shift();
    if (!show) {
      running = false;
      const { display, hype } = get();
      audio.setBed(bedLevel(display, hype));
      set({ phase: 'idle', busy: false, current: null });
      return;
    }
    running = true;
    onDeck = show;
    if (skipPending) {
      skipPending = false;
      get().skip();
      return;
    }
    if (get().phase !== 'spin') startSpin(show.pace, false);
    const minSpin = show.pace === 'mine' ? MIN_SPIN_MS.mine : MIN_SPIN_MS.theirs * PACE_SCALE[show.pace] * 1.5;
    // In show time: at() applies the automation clock to whatever is left
    const waited = (performance.now() - spinStart) / TIME_SCALE;
    at(minSpin - waited, () => stopReels(show));
  }

  function stopReels(show: Show): void {
    const scale = PACE_SCALE[show.pace];
    const gap = show.teaseMs ?? Math.round(DIE_LOCK_GAP_MS * scale);
    set({ phase: 'stop' });

    // Die 1 locks
    const lock1 = () => {
      const { dice } = get();
      set({
        dice: { ...dice, faces: [show.dice[0], dice.faces[1]], spinning: [false, true], teaseMs: show.teaseMs, lockKeys: [dice.lockKeys[0] + 1, dice.lockKeys[1]] },
      });
      audio.play('reel.stop', { gain: 0.8 });
      buzz(HAPTIC.dieLock);
      if (show.teaseMs) {
        stopSpinTicks();
        audio.play('reel.tease', { gain: 0.8, duration: show.teaseMs / 1000 });
        // The reel clicks slower and slower, like a slot machine's last reel
        let tickAt = 0;
        let interval = 60;
        let rise = 0;
        while (tickAt + interval < show.teaseMs - 40) {
          tickAt += interval;
          interval *= 1.17;
          const pitch = rise++;
          at(tickAt, () => audio.play('reel.tick', { gain: 0.6, pitch }));
        }
        if (show.perspective === 'offense') audio.play('crowd.ohh', { gain: 0.45 }, show.teaseMs * 0.25);
      }
    };
    // Die 2 locks, the total stamps
    const lock2 = () => {
      stopSpinTicks();
      const { dice } = get();
      set({
        dice: { ...dice, faces: [show.dice[0], show.dice[1]], spinning: [false, false], teaseMs: null, lockKeys: [dice.lockKeys[0], dice.lockKeys[1] + 1] },
      });
      audio.play('reel.stop', { gain: 0.9, pitch: 3 });
      buzz(HAPTIC.dieLock);
    };
    const showTotal = () => {
      const { dice } = get();
      const callout = diceCallout(show.dice);
      set({ dice: { ...dice, total: show.total, callout } });
      audio.play('total.pop', { gain: 0.7, pitch: PENTATONIC[Math.min(PENTATONIC.length - 1, show.total - 2)] - 5 });
      // A pair: a quick two-note ding, like matching symbols on a reel
      if (callout && show.pace !== 'catchup') {
        const g = show.pace === 'mine' ? 0.55 : 0.35;
        audio.play('chime.run', { gain: g, pitch: 12 }, 70);
        audio.play('chime.run', { gain: g, pitch: 19 }, 170);
      }
    };

    lock1();
    at(gap, lock2);
    at(gap + 120 * scale, showTotal);
    at(gap + (show.pace === 'mine' ? 420 : 240) * scale, () => reveal(show));
  }

  function reveal(show: Show): void {
    const { beats } = show;
    const reduced = prefersReducedMotion();
    const { dice } = get();
    set({ phase: 'reveal', current: show, dice: { ...dice, stage: false } });

    // Sound
    for (const cue of show.cues) audio.play(cue.cue, { gain: cue.gain, pitch: cue.pitch }, cue.at);
    if (show.good && show.tier >= 2) audio.setBed(Math.min(1, bedLevel(show.prev, get().hype) + 0.25));

    // Voice: big hits are called as they happen, everything else on the stamp
    if (show.voice) {
      const voiceAt = ['homeRun', 'triple', 'double'].includes(show.outcome) || show.tags.includes('nearMiss') ? beats.contactAt : beats.stampAt;
      at(voiceAt, () => speak(show.voice!));
    }

    // Runners leave their bases
    if (show.runners.length) {
      at(beats.runnersAt, () => {
        const display = get().display ?? show.prev;
        const leaving: [boolean, boolean, boolean] = [...display.bases];
        for (const move of show.runners) if (move.from > 0) leaving[move.from - 1] = false;
        set({ display: { ...display, bases: leaving } });
      });
      const arrive = Math.max(...show.runners.map((m) => beats.runnersAt + (m.to - m.from) * beats.legMs));
      at(arrive, () => {
        const display = get().display ?? show.prev;
        set({ display: { ...display, bases: basesAfter(show.prev.bases, show.runners) } });
      });
    }

    // The stamp, the outs, the hits, the crowd meter, the burst
    at(beats.stampAt, () => {
      const display = get().display ?? show.prev;
      const isOut = ['strikeout', 'groundOut', 'flyOut'].includes(show.outcome);
      set({
        stamp: { key: show.id, headline: show.headline, subline: show.subline, ink: show.stampInk, tier: show.tier, good: show.good, settled: false },
        display: {
          ...display,
          outs: isOut ? Math.min(3, show.prev.outs + 1) : display.outs,
          teamStats: show.next.teamStats ?? display.teamStats,
        },
      });
      applyStats(show);
      buzz(show.haptic);
      // Each line of the pay-out rings in, a step up the ladder (catch-up stays quiet)
      if (show.pace !== 'catchup') {
        const paid = show.manager?.events.filter((event) => event.points > 0) ?? [];
        paid.forEach((_, i) => audio.play('chime.run', { gain: 0.35, pitch: PENTATONIC[Math.min(PENTATONIC.length - 1, i + 2)] }, (300 + i * 160) * PACE_SCALE[show.pace]));
      }
    });

    const burstAt = show.outcome === 'homeRun' ? beats.landAt : beats.stampAt;
    if (show.confetti || show.shake || show.flash) {
      at(burstAt, () =>
        set({
          burst: {
            key: Date.now(),
            tier: show.tier,
            confetti: reduced ? 0 : show.confetti,
            shake: reduced ? 0 : show.shake,
            flash: reduced ? null : show.flash,
            fireworks: !reduced && show.good && show.tier >= 3,
          },
        })
      );
    }

    // Each run flies to the scoreboard and flips it
    beats.scoreAts.forEach((scoreAt, i) => {
      const id = `${show.id}-run-${i}`;
      at(scoreAt, () => set({ tokens: [...get().tokens, { id, side: show.battingSide, good: show.good }] }));
      at(scoreAt + 450, () => {
        const display = get().display ?? show.prev;
        set({ display: withRun(display, show.battingSide, show.prev.inning), tokens: get().tokens.filter((t) => t.id !== id) });
      });
    });

    at(show.durationMs, () => settle(show));
  }

  function settle(show: Show): void {
    onDeck = null;
    set({ stamp: get().stamp ? { ...get().stamp!, settled: true } : null, current: null });
    if (show.bumper || show.gameOver) {
      runBumper(show);
      return;
    }
    settleDisplay(show);
    afterShow(show);
  }

  function runBumper(show: Show): void {
    const scale = Math.max(0.55, PACE_SCALE[show.pace]);
    if (!show.bumper) {
      // The final out or the walk-off: the game screen takes it from here
      settleDisplay(show);
      afterShow(show);
      return;
    }
    const hold = (show.bumper.stretch ? BUMPER_MS.stretch : BUMPER_MS.inning) * scale;
    set({ phase: 'bumper', bumper: show.bumper, bumperMs: hold });
    audio.play(show.bumper.stretch ? 'organ.stretch' : 'organ.inning', { gain: 0.8 });
    const nextSide: Side = show.next.isTopOfInning ? 0 : 1;
    if (nextSide === get().viewerSide) audio.play('crowd.letsGo', { gain: 0.7 }, 700 * scale);
    at(hold, () => {
      set({ bumper: null, stamp: null });
      settleDisplay(show);
      afterShow(show);
    });
  }

  /** Walk-up: the PA introduces your leadoff man and anyone swinging a hot bat */
  function walkUp(leadoff: boolean): void {
    const { display, viewerSide, lines } = get();
    if (queue.length || !display || display.isGameOver || !batterFor) return;
    const battingSide: Side = display.isTopOfInning ? 0 : 1;
    const next = batterFor(display);
    if (battingSide !== viewerSide || !next) return;
    const line = lines[next];
    const hot = line && line.h >= 2 ? `${line.h} for ${line.ab} today` : null;
    if (!leadoff && !hot) return;
    at(250, () => {
      audio.play('organ.walkup', { gain: 0.6 });
      speak(walkUpCall(next, hot), 'pa');
    });
  }

  function afterShow(show: Show): void {
    const { display, hype } = get();
    audio.setBed(bedLevel(display, hype));
    walkUp(show.halfInningEnded);
    runNext();
  }

  return {
    phase: 'idle',
    busy: false,
    dice: initialDice,
    display: null,
    current: null,
    stamp: null,
    burst: null,
    bumper: null,
    bumperMs: BUMPER_MS.inning,
    tokens: [],
    calls: [],
    hype: 25,
    rally: 0,
    lines: {},
    highlights: [],
    points: 0,
    pop: null,
    viewerSide: 1,
    teamNames: ['Visitor', 'Home'],

    init: ({ state, viewerSide, teamNames, batterFor: resolver, billing: line, points }) => {
      clearTimers();
      stopRattle();
      stopSpinTicks();
      queue = [];
      running = false;
      onDeck = null;
      skipPending = false;
      pendingPace = null;
      tail = state;
      batterFor = resolver ?? null;
      billing = line ?? null;
      set({
        phase: 'idle',
        busy: false,
        dice: initialDice,
        display: state,
        current: null,
        stamp: null,
        burst: null,
        bumper: null,
        tokens: [],
        calls: [],
        hype: 25,
        rally: 0,
        lines: {},
        highlights: [],
        points: points ?? 0,
        pop: null,
        viewerSide,
        teamNames,
      });
      audio.startBed(bedLevel(state, 25));
      if (isFirstPitch(state)) get().playBall();
    },

    playBall: () => {
      if (running || get().busy) return;
      // Held like a show: a play that lands meanwhile waits its turn in the queue
      running = true;
      set({ phase: 'bumper', busy: true, bumper: openerBumper(get().teamNames, billing), bumperMs: OPENER_MS, stamp: null });
      // The tap that started the game counts as the gesture audio needs (R3)
      audio.unlock();
      at(60, () => {
        audio.play('organ.playBall', { gain: 0.85 });
        audio.play('crowd.cheer', { gain: 0.6 }, 1300);
      });
      at(1000, () => speak({ text: 'Play ball!', excitement: 2 }));
      at(OPENER_MS, () => {
        set({ bumper: null });
        runNext();
        if (!running) walkUp(true);
      });
    },

    syncDisplay: (state) => {
      if (running || queue.length || get().busy) return;
      tail = state;
      set({ display: state });
      if (state) audio.setBed(bedLevel(state, get().hype));
    },

    syncPoints: (points) => {
      if (running || queue.length || get().busy) return;
      if (points !== get().points) set({ points });
    },

    windup: () => {
      if (get().busy) return;
      audio.unlock();
      windupStart = performance.now();
      // The last roll's total belongs to the last play: clear it for the new pull
      set({ phase: 'windup', busy: true, dice: { ...get().dice, total: null, callout: null }, stamp: get().stamp ? { ...get().stamp!, settled: true } : null });
      // A full crowd meter earns "Charge!" as you wind up (GAME-FEEL decision log)
      if (get().hype >= 100) {
        audio.play('organ.charge', { gain: 0.9 });
        set({ hype: 60 });
      }
      stopRattle();
      const shake = () => {
        const held = performance.now() - windupStart;
        audio.play('dice.rattle', { gain: Math.min(1, 0.45 + held / 1400) });
        buzz(HAPTIC.windupTick);
      };
      shake();
      rattleTimer = setInterval(shake, 95);
    },

    launch: (pace) => {
      stopRattle();
      pendingPace = pace;
      audio.unlock();
      if (pace === 'mine') audio.play('dice.throw', { gain: 0.9 });
      startSpin(pace, pace === 'mine' && !prefersReducedMotion());
    },

    abort: () => {
      stopRattle();
      stopSpinTicks();
      pendingPace = null;
      skipPending = false;
      if (running) return;
      const { dice } = get();
      set({ phase: 'idle', busy: false, dice: { ...dice, spinning: [false, false], stage: false, teaseMs: null } });
    },

    enqueue: (result) => {
      const { viewerSide, teamNames, rally, lines, display } = get();
      const prev = tail ?? display ?? result.newState;
      const backlog = queue.length > 0 || (running && pendingPace === null);
      const pace: Pace = pendingPace ?? (backlog ? 'catchup' : 'theirs');
      pendingPace = null;
      const battingSide: Side = prev.isTopOfInning ? 0 : 1;
      const show = planShow({
        result,
        prev,
        viewerSide,
        pace,
        teamNames,
        rallyCount: battingSide === viewerSide ? rally : 0,
        batterLine: lines[result.batter.name],
      });
      show.manager = (result as RollResultEvent & { manager?: PlayManager }).manager;
      tail = result.newState;
      queue.push(show);
      if (!running) runNext();
    },

    skip: () => {
      const { phase } = get();
      // Reels spinning, the server hasn't answered: skip as soon as it does
      if (phase === 'spin' && !running) {
        skipPending = true;
        return;
      }
      if (phase !== 'spin' && phase !== 'stop' && phase !== 'reveal' && phase !== 'bumper') return;
      clearTimers();
      stopSpinTicks();
      audio.cutLong();
      hush();
      const current = get().current ?? onDeck;
      const all = [...(current ? [current] : []), ...queue];
      queue = [];
      running = false;
      onDeck = null;
      const last = all[all.length - 1];
      // Everything not yet counted gets counted, then the screen snaps to the truth
      for (const show of all) {
        if (!get().calls.some((c) => c.id === show.id)) applyStats(show);
      }
      const { dice } = get();
      set({
        phase: 'idle',
        busy: false,
        current: null,
        bumper: null,
        tokens: [],
        display: last ? last.next : get().display,
        dice: last ? { ...dice, faces: last.dice, spinning: [false, false], teaseMs: null, total: last.total, stage: false } : dice,
        stamp: last ? { key: last.id, headline: last.headline, subline: last.subline, ink: last.stampInk, tier: last.tier, good: last.good, settled: true } : get().stamp,
      });
      tail = last ? last.next : tail;
      audio.setBed(bedLevel(get().display, get().hype));
    },

    reset: () => {
      clearTimers();
      stopRattle();
      stopSpinTicks();
      queue = [];
      running = false;
      onDeck = null;
      skipPending = false;
      pendingPace = null;
      tail = null;
      batterFor = null;
      billing = null;
      hush();
      audio.stopBed();
      set({ phase: 'idle', busy: false, current: null, stamp: null, burst: null, bumper: null, tokens: [], display: null, pop: null });
    },
  };
});
