/**
 * The director: turns one play from the server into a planned show. Pure and
 * deterministic for a given input, so the rules in docs/GAME-FEEL.md can be
 * unit tested.
 *
 * It never changes facts (GAME-FEEL H1–H2): the dice, outcome, runs and the
 * state the show ends on all come from the server's result.
 */

import type { GameState, OutcomeType } from '../types';
import type { RollResultEvent } from '../types/contracts/index.js';
import { BASE_POINTS, runnerMoves } from './bases';
import { boothColor, pick, playCall, voiceCall, type CallContext, type Zone } from './commentary';
import { isLateAndClose } from './tension';
import {
  PACE_SCALE,
  type BallFlight,
  type Bumper,
  type CueCall,
  type MomentTag,
  type Pace,
  type Perspective,
  type Point,
  type Show,
  type Side,
  type Tier,
} from './types';

export interface BatterLine {
  /** Which team he bats for */
  side?: Side;
  ab: number;
  h: number;
  hr: number;
}

export interface PlanInput {
  result: RollResultEvent;
  /** What the screen showed before this play */
  prev: GameState;
  /** The viewer's side: 0 visitor, 1 home */
  viewerSide: Side;
  pace: Pace;
  teamNames: [string, string];
  /** Viewer's batters who reached base in a row this half-inning, before this play */
  rallyCount: number;
  /** The batter's line in this game before this play */
  batterLine?: BatterLine;
}

const POSITIVE: OutcomeType[] = ['homeRun', 'triple', 'double', 'single', 'walk'];
const HITS: OutcomeType[] = ['homeRun', 'triple', 'double', 'single'];

/** GAME-FEEL §10: reveal-to-settle for a good-for-you play, by tier */
export const TIER_BUDGET_MS = [1100, 1500, 2100, 3200, 4500] as const;
/** GAME-FEEL P9: a bad-for-you play never runs longer than this */
const BAD_BUDGET_MS = [1000, 1200, 1400, 1700, 2100] as const;

export const CONFETTI = [0, 16, 48, 110, 220] as const;
const SHAKE: Show['shake'][] = [0, 0, 1, 2, 3];

/** GAME-FEEL §11 */
export const HAPTICS: Record<Tier, number[]> = {
  0: [25],
  1: [40],
  2: [40, 30, 60],
  3: [50, 30, 50, 30, 120],
  4: [60, 40, 60, 40, 100, 60, 160],
};
const HAPTIC_BAD = [90];

/** Run chimes climb the C-major pentatonic (GAME-FEEL P7), in semitones */
export const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export const DIE_LOCK_GAP_MS = 180;
export const MIN_SPIN_MS = { mine: 650, theirs: 350 } as const;

/** Small, fast, seedable PRNG (mulberry32) */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFor(result: RollResultEvent, prev: GameState): number {
  if (typeof result.sim?.turnIndex === 'number') return result.sim.turnIndex * 7919 + 17;
  const [a, b] = result.diceRolls;
  return a * 7 + b * 13 + prev.inning * 31 + prev.outs * 5 + (prev.isTopOfInning ? 3 : 0) + prev.currentBatterIndex * 17;
}

/**
 * A pair on the dice gets its own little call, like matching symbols on a
 * reel. It celebrates the dice, never the odds: doubles change nothing (H4).
 */
export function diceCallout([a, b]: [number, number]): string | null {
  if (a !== b) return null;
  if (a === 1) return 'Snake eyes!';
  if (a === 6) return 'Boxcars!';
  return 'Doubles!';
}

/** How long the "Play ball!" card holds, in ms (GAME-FEEL §1, the opener) */
export const OPENER_MS = 2400;
/** How long the card between halves holds, before pace (GAME-FEEL §10) */
export const BUMPER_MS = { inning: 2200, stretch: 3800 } as const;

/**
 * Nobody has batted yet. Every play makes an out, puts a runner on or scores,
 * so a clean first inning with the leadoff man up means the first pitch.
 */
export function isFirstPitch(state: GameState | null): boolean {
  if (!state || state.isGameOver) return false;
  const lineupsUntouched = state.lineupIndex ? state.lineupIndex[0] === 0 && state.lineupIndex[1] === 0 : state.currentBatterIndex === 0;
  return (
    state.inning === 1 &&
    state.isTopOfInning &&
    state.outs === 0 &&
    state.scores[0] === 0 &&
    state.scores[1] === 0 &&
    !state.bases.some(Boolean) &&
    lineupsUntouched
  );
}

/** The card for the first pitch: visitors first, as a ballpark says it */
export function openerBumper(teamNames: [string, string], billing?: string | null): Bumper {
  return { title: 'Play ball!', sub: `${teamNames[0]} at ${teamNames[1]}`, opener: true, ...(billing ? { kicker: billing } : {}) };
}

export function ordinal(n: number): string {
  const suffix = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

// ---------------------------------------------------------------------------
// Story: what this play means
// ---------------------------------------------------------------------------

export function momentTags(input: PlanInput, perspective: Perspective): MomentTag[] {
  const { result, prev } = input;
  const next = result.newState;
  const outcome = result.outcome;
  const runs = result.runsScored;
  const total = result.diceRolls[0] + result.diceRolls[1];
  const battingSide: Side = prev.isTopOfInning ? 0 : 1;
  const fieldingSide: Side = battingSide === 0 ? 1 : 0;
  const before = prev.scores[battingSide];
  const after = before + runs;
  const them = prev.scores[fieldingSide];
  const tags: MomentTag[] = [];

  if (outcome === 'homeRun' && prev.bases.every(Boolean)) tags.push('grandSlam');
  if (next.isGameOver && battingSide === 1 && runs > 0 && before <= them && after > them) tags.push('walkOff');
  if (runs > 0 && before <= them && after > them) tags.push(before < them ? 'leadChange' : 'goAhead');
  if (runs > 0 && after === them) tags.push('tying');
  if (runs > 0 && prev.outs === 2) tags.push('twoOutRbi');
  if (runs >= 2) tags.push('multiRun');
  if (isLateAndClose(prev)) tags.push('lateClose');

  const isOut = !POSITIVE.includes(outcome);
  if (isOut && (outcome === 'flyOut' || outcome === 'groundOut') && total >= 10) tags.push('nearMiss');
  if (HITS.includes(outcome) && total <= 4) tags.push('luckyBreak');
  if (outcome === 'strikeout' && perspective === 'defense') tags.push('punchout');

  const halfEnded = isOut && prev.outs + result.outsRecorded >= 3;
  if (halfEnded) {
    tags.push('inningEnd');
    const left = prev.bases.filter(Boolean).length;
    if (left > 0) tags.push('stranded');
    if (perspective === 'defense' && (left >= 2 || prev.bases[1] || prev.bases[2])) tags.push('escape');
    // Runners only leave the bases by scoring, so empty bases and no runs this
    // half mean nobody reached: three up, three down
    const half = prev.inningScores?.[prev.inning - 1];
    if (prev.outs === 2 && left === 0 && half && half[battingSide] === 0) tags.push('oneTwoThree');
  }
  if (next.isGameOver) tags.push('gameOver');

  if (HITS.includes(outcome) && input.batterLine && input.batterLine.h >= 1) tags.push('hotBat');
  if (perspective === 'offense' && POSITIVE.includes(outcome) && input.rallyCount + 1 >= 3) tags.push('rally');

  return tags;
}

/**
 * GAME-FEEL §2: base tier plus escalators, with the overrides.
 *
 * Escalators add at most +1, or +2 when the game is late and close. Only the
 * overrides reach tier 4 (grand slam, walk-off), plus one earned case: a
 * home run that ties it or takes the lead, late and close.
 */
export function tierFor(outcome: OutcomeType, tags: MomentTag[], perspective: Perspective): Tier {
  const has = (tag: MomentTag) => tags.includes(tag);
  if (has('grandSlam') || has('walkOff')) return 4;

  const positive = POSITIVE.includes(outcome);
  const story = has('goAhead') || has('leadChange') || has('tying');
  const cap = has('lateClose') ? 2 : 1;
  let base: number;
  let escalators = 0;

  if (positive) {
    base = outcome === 'homeRun' ? 3 : outcome === 'double' || outcome === 'triple' ? 2 : 1;
    if (has('multiRun')) escalators++;
    if (story) escalators++;
    if (has('twoOutRbi')) escalators++;
    if (outcome === 'homeRun' && story && has('lateClose')) return 4;
  } else if (perspective === 'defense') {
    // Their out is your win: a K is a small celebration, ending the inning more
    base = outcome === 'strikeout' ? 1 : 0;
    if (has('inningEnd')) escalators++;
    if (has('escape')) escalators++;
    if (has('oneTwoThree')) escalators++;
    if (has('nearMiss')) escalators++;
  } else {
    base = 0;
  }

  return Math.min(3, base + Math.min(cap, escalators)) as Tier;
}

// ---------------------------------------------------------------------------
// Words: headline, subline, ink
// ---------------------------------------------------------------------------

function headlineFor(outcome: OutcomeType, tags: MomentTag[], perspective: Perspective, seed: number): string {
  const has = (tag: MomentTag) => tags.includes(tag);
  if (perspective === 'offense') {
    switch (outcome) {
      case 'homeRun':
        if (has('walkOff')) return 'Walk-off!';
        if (has('grandSlam')) return 'Grand slam!';
        return pick(['Home run!', 'Gone!', 'Outta here!'], seed);
      case 'triple':
        return 'Triple!';
      case 'double':
        return has('walkOff') ? 'Walk-off!' : 'Double!';
      case 'single':
        if (has('walkOff')) return 'Walk-off!';
        return has('luckyBreak') ? 'Lucky bounce!' : 'Single!';
      case 'walk':
        return has('walkOff') ? 'Walk-off walk!' : 'Ball four!';
      case 'strikeout':
        return 'Strike three';
      case 'groundOut':
        return has('nearMiss') ? 'Diving stop!' : 'Grounded out';
      case 'flyOut':
        return has('nearMiss') ? 'Robbed!' : 'Fly out';
    }
  }
  // Their at-bat: your wins are outs
  if (has('escape')) return 'Escape!';
  if (has('oneTwoThree')) return '1-2-3 inning!';
  switch (outcome) {
    case 'strikeout':
      return has('inningEnd') ? 'Side retired!' : pick(['Punch out!', 'K!', 'Rung up!'], seed);
    case 'groundOut':
      if (has('nearMiss')) return 'Diving stop!';
      return has('inningEnd') ? 'Side retired!' : 'Out at first!';
    case 'flyOut':
      if (has('nearMiss')) return 'What a catch!';
      return has('inningEnd') ? 'Side retired!' : 'Caught!';
    case 'homeRun':
      return has('grandSlam') ? 'Grand slam' : has('walkOff') ? 'Walk-off' : 'Home run';
    case 'triple':
      return 'Triple';
    case 'double':
      return 'Double';
    case 'single':
      return 'Single';
    case 'walk':
      return 'Walk';
  }
  return '';
}

function sublineFor(input: PlanInput, tags: MomentTag[], good: boolean, perspective: Perspective): string | null {
  const has = (tag: MomentTag) => tags.includes(tag);
  const runs = input.result.runsScored;
  const battingSide: Side = input.prev.isTopOfInning ? 0 : 1;
  const parts: string[] = [];

  if (runs > 0) parts.push(good ? `+${runs} ${runs === 1 ? 'run' : 'runs'}` : `${runs} ${runs === 1 ? 'run scores' : 'runs score'}`);
  if (has('walkOff')) parts.push(`${input.teamNames[battingSide]} win!`);
  else if (has('leadChange')) parts.push('Lead change!');
  else if (has('goAhead')) parts.push('Go-ahead!');
  else if (has('tying')) parts.push('Tie game!');
  else if (has('twoOutRbi') && good) parts.push('Two-out RBI');

  if (perspective === 'defense' && has('escape')) {
    const left = input.prev.bases.filter(Boolean).length;
    parts.push(`${left} left on base`);
  } else if (perspective === 'defense' && has('oneTwoThree')) {
    parts.push('Three up, three down');
  } else if (perspective === 'defense' && has('inningEnd') && good) {
    parts.push('Inning over');
  }
  if (perspective === 'offense' && has('nearMiss')) parts.push('So close!');
  if (good && has('rally')) parts.push(`Rally ×${input.rallyCount + 1}`);
  if (good && has('hotBat') && input.batterLine) {
    const h = input.batterLine.h + 1;
    const ab = input.batterLine.ab + 1;
    parts.push(`${h}-for-${ab} today`);
  }

  return parts.length ? parts.slice(0, 2).join(' · ') : null;
}

function stampInkFor(outcome: OutcomeType, tags: MomentTag[], good: boolean, perspective: Perspective): string {
  if (!good) {
    if (perspective === 'offense' && tags.includes('nearMiss')) return 'var(--color-orange)';
    return perspective === 'offense' ? 'var(--color-paper-light)' : 'var(--color-paper-dark)';
  }
  if (perspective === 'defense') {
    if (tags.includes('escape') || tags.includes('inningEnd')) return 'var(--color-yellow)';
    return outcome === 'strikeout' ? 'var(--color-blue)' : 'var(--color-green)';
  }
  switch (outcome) {
    case 'homeRun':
    case 'triple':
      return 'var(--color-pink)';
    case 'walk':
      return 'var(--color-green)';
    default:
      return 'var(--color-yellow)';
  }
}

// ---------------------------------------------------------------------------
// The ball
// ---------------------------------------------------------------------------

const HOME = BASE_POINTS[0];
const FIRST = BASE_POINTS[1];
const MOUND: Point = { x: 200, y: 279 };
const PLATE: Point = { x: 200, y: 343 };

const FIELDERS: Record<string, Point> = {
  '1B': { x: 290, y: 262 },
  '2B': { x: 250, y: 200 },
  SS: { x: 150, y: 200 },
  '3B': { x: 110, y: 262 },
  LF: { x: 84, y: 146 },
  CF: { x: 200, y: 98 },
  RF: { x: 316, y: 146 },
};

/** A point `r` field units from home, `deg` degrees off straightaway centre (negative is left field) */
export function polar(r: number, deg: number): Point {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.round(HOME.x + r * Math.sin(rad)), y: Math.round(HOME.y - r * Math.cos(rad)) };
}

function zoneAngle(zone: Zone, rand: () => number, min: number, max: number): number {
  const mag = min + rand() * (max - min);
  if (zone === 'center') return (rand() * 2 - 1) * Math.min(12, max);
  return zone === 'left' ? -mag : mag;
}

export function ballFlightFor(outcome: OutcomeType, zone: Zone, tags: MomentTag[], rand: () => number): BallFlight {
  const nearMiss = tags.includes('nearMiss');
  switch (outcome) {
    case 'strikeout':
      return { kind: 'pitch', from: MOUND, to: PLATE, arc: 0, durationMs: 260, caught: true };
    case 'walk':
      return { kind: 'pitch', from: MOUND, to: { x: 224, y: 340 }, arc: 4, durationMs: 300, caught: true };
    case 'groundOut': {
      const fielder = zone === 'left' ? (rand() < 0.5 ? '3B' : 'SS') : zone === 'right' ? (rand() < 0.5 ? '2B' : '1B') : rand() < 0.5 ? 'SS' : '2B';
      const to = FIELDERS[fielder];
      return {
        kind: 'grounder',
        from: HOME,
        to,
        arc: 0,
        durationMs: nearMiss ? 300 : 380,
        caught: true,
        then: fielder === '1B' ? undefined : { to: FIRST, durationMs: 240, kind: 'throw' },
      };
    }
    case 'flyOut': {
      if (nearMiss) {
        const deg = zoneAngle(zone, rand, 14, 40);
        return { kind: 'fly', from: HOME, to: polar(262, deg), arc: 150, durationMs: 950, caught: true };
      }
      const fielder = zone === 'left' ? 'LF' : zone === 'right' ? 'RF' : 'CF';
      return { kind: 'fly', from: HOME, to: FIELDERS[fielder], arc: 120, durationMs: 780, caught: true };
    }
    case 'single':
      return { kind: 'liner', from: HOME, to: polar(160 + rand() * 25, zoneAngle(zone, rand, 10, 38)), arc: 16, durationMs: 420, caught: false };
    case 'double':
      return { kind: 'liner', from: HOME, to: polar(232, zoneAngle(zone, rand, 22, 40)), arc: 55, durationMs: 560, caught: false };
    case 'triple':
      return { kind: 'liner', from: HOME, to: polar(252, zoneAngle(zone, rand, 36, 43)), arc: 70, durationMs: 640, caught: false };
    case 'homeRun': {
      const deg = zoneAngle(zone, rand, 10, 38);
      return {
        kind: 'homer',
        from: HOME,
        to: polar(300, deg),
        arc: 170,
        durationMs: 950,
        caught: false,
        then: { to: polar(460, deg), durationMs: 380, kind: 'gone' },
      };
    }
  }
  return { kind: 'pitch', from: MOUND, to: PLATE, arc: 0, durationMs: 260, caught: true };
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

const TEASE_CHANCE: Record<Perspective, Record<OutcomeType, number>> = {
  offense: { homeRun: 1, triple: 0.9, double: 0.7, single: 0.25, walk: 0.12, flyOut: 0.06, groundOut: 0.06, strikeout: 0.05 },
  defense: { homeRun: 0.55, triple: 0.2, double: 0.1, single: 0.03, walk: 0.03, flyOut: 0.04, groundOut: 0.04, strikeout: 0.04 },
};

export function teaseChance(outcome: OutcomeType, tags: MomentTag[], perspective: Perspective, pace: Pace): number {
  if (pace === 'catchup') return 0;
  let chance = TEASE_CHANCE[perspective][outcome];
  if (tags.includes('nearMiss')) chance = Math.max(chance, perspective === 'offense' ? 0.5 : 0.15);
  if (tags.includes('walkOff') || tags.includes('grandSlam')) chance = 1;
  return pace === 'fast' ? chance * 0.3 : chance;
}

export function planShow(input: PlanInput): Show {
  const { result, prev, viewerSide, pace } = input;
  const next = result.newState;
  const outcome = result.outcome;
  const runs = result.runsScored;
  const dice = result.diceRolls;
  const total = dice[0] + dice[1];
  const battingSide: Side = prev.isTopOfInning ? 0 : 1;
  const perspective: Perspective = battingSide === viewerSide ? 'offense' : 'defense';
  const positive = POSITIVE.includes(outcome);
  const good = perspective === 'offense' ? positive : !positive;
  const seed = seedFor(result, prev);
  const rand = rng(seed);
  const scale = PACE_SCALE[pace];
  const t = (ms: number) => Math.round(ms * scale);

  const tags = momentTags(input, perspective);
  const tier = tierFor(outcome, tags, perspective);
  const has = (tag: MomentTag) => tags.includes(tag);

  const zone: Zone = pick(['left', 'center', 'right'] as const, Math.floor(rand() * 3));
  const ball = ballFlightFor(outcome, zone, tags, rand);
  const runners = runnerMoves(prev.bases, outcome);

  // Tease: decided now that the result is known (GAME-FEEL §5)
  const teased = rand() < teaseChance(outcome, tags, perspective, pace);
  const teaseMs = teased ? t(700 + tier * 150) : null;

  // --- Beats, unscaled, relative to the reveal ---
  const pitchMs = ball.kind === 'pitch' ? 0 : 240;
  const contactAt = pitchMs + ball.durationMs * (ball.kind === 'pitch' ? 1 : 0);
  const flightMs = ball.kind === 'pitch' ? 0 : ball.durationMs;
  const landAt = contactAt + flightMs;
  const throwArrive = ball.then?.kind === 'throw' ? landAt + ball.then.durationMs : null;

  const isTrot = outcome === 'homeRun';
  const legMs = isTrot ? 300 : good ? 230 : 170;
  const runnersAt = contactAt + (isTrot ? 280 : 90);
  const scoreAts = runners
    .filter((m) => m.to === 4)
    .map((m) => runnersAt + (m.to - m.from) * legMs)
    .sort((a, b) => a - b);

  const stampAt =
    outcome === 'homeRun'
      ? contactAt + 700
      : outcome === 'strikeout' || outcome === 'walk'
        ? contactAt
        : throwArrive ?? landAt;

  const lastScore = scoreAts.length ? scoreAts[scoreAts.length - 1] + 520 : 0;
  const budget = good ? TIER_BUDGET_MS[tier] : BAD_BUDGET_MS[tier];
  const settleAt = Math.max(budget, lastScore, stampAt + 700, (throwArrive ?? landAt) + 300);

  // --- Sound ---
  const cues: CueCall[] = [];
  const cue = (at: number, id: CueCall['cue'], gain?: number, pitch?: number) => cues.push({ at: t(at), cue: id, gain, pitch });

  if (ball.kind !== 'pitch') cue(0, 'throw.zip', 0.35);
  else cue(0, 'throw.zip', 0.5);

  switch (outcome) {
    case 'strikeout':
      cue(contactAt, 'mitt.pop', 1);
      cue(contactAt + 110, 'ump.strike3', 1);
      if (good) cue(contactAt + 260, tier >= 2 ? 'crowd.roar' : 'crowd.cheer', tier >= 2 ? 0.8 : 0.7);
      else cue(contactAt + 300, 'crowd.groan', 0.45);
      break;
    case 'walk':
      cue(contactAt, 'mitt.pop', 0.5);
      if (good) {
        cue(contactAt + 150, 'crowd.cheer', 0.55);
        cue(stampAt + 120, 'organ.walkup', 0.6);
      } else cue(contactAt + 200, 'crowd.groan', 0.35);
      break;
    case 'groundOut':
      cue(contactAt, has('nearMiss') ? 'bat.crack' : 'bat.tock', has('nearMiss') ? 0.9 : 0.8);
      if (has('nearMiss')) cue(contactAt + 60, 'crowd.ohh', perspective === 'offense' ? 0.9 : 0.6);
      cue(landAt, 'mitt.pop', 0.55);
      if (throwArrive) {
        cue(landAt + 20, 'throw.zip', 0.45);
        cue(throwArrive, 'mitt.pop', 0.85);
      }
      if (good) cue((throwArrive ?? landAt) + 60, tier >= 2 ? 'crowd.roar' : 'crowd.cheer', tier >= 2 ? 0.8 : 0.6);
      else cue((throwArrive ?? landAt) + 80, 'crowd.groan', has('nearMiss') ? 0.7 : 0.35);
      break;
    case 'flyOut':
      cue(contactAt, has('nearMiss') ? 'bat.crackBig' : 'bat.tock', has('nearMiss') ? 1 : 0.75);
      cue(contactAt + 40, 'ball.whoosh', 0.4);
      cue(contactAt + 120, 'crowd.ohh', has('nearMiss') ? 1 : 0.45);
      cue(landAt, 'mitt.pop', 0.8);
      if (good) cue(landAt + 60, tier >= 2 ? 'crowd.roar' : 'crowd.cheer', tier >= 2 ? 0.8 : 0.6);
      else cue(landAt + 100, 'crowd.groan', has('nearMiss') ? 0.85 : 0.35);
      break;
    case 'single':
      cue(contactAt, 'bat.crack', 0.9);
      if (good) cue(contactAt + 140, tier >= 2 ? 'crowd.roar' : 'crowd.cheer', tier >= 2 ? 0.8 : 0.7);
      else cue(contactAt + 200, 'crowd.groan', 0.4);
      break;
    case 'double':
    case 'triple':
      cue(contactAt, 'bat.crackBig', 1);
      cue(contactAt + 30, 'ball.whoosh', 0.5);
      if (good) {
        cue(contactAt + 100, 'crowd.roar', 0.85);
        cue(stampAt + 60, 'organ.stab', 0.8);
      } else cue(contactAt + 220, 'crowd.groan', 0.55);
      break;
    case 'homeRun':
      cue(contactAt, 'bat.crackBig', 1);
      cue(contactAt + 40, 'ball.whoosh', 0.8);
      if (good) {
        cue(contactAt + 80, 'crowd.roar', 1);
        cue(landAt, 'horn.homer', 1);
        cue(landAt + 250, 'fireworks', tier >= 4 ? 1 : 0.75);
        cue(landAt + 650, 'organ.charge', 0.9);
        if (tier >= 4) cue(landAt + 2300, 'organ.victory', 0.85);
      } else {
        cue(contactAt + 300, 'crowd.ohh', 0.5);
        cue(landAt, 'crowd.groan', 0.9);
        cue(landAt + 450, 'organ.womp', 0.7);
      }
      break;
  }

  cue(stampAt, 'stamp.thud', good ? 0.5 + tier * 0.12 : 0.35);
  if (perspective === 'defense' && good && has('inningEnd')) cue(stampAt + 200, 'organ.stab', 0.7);
  if (good && has('rally') && outcome !== 'homeRun') cue(stampAt + 220, 'organ.climb', 0.6);
  if (has('walkOff') && outcome !== 'homeRun') {
    cue(stampAt + 100, 'crowd.roar', 1);
    cue(stampAt + 300, 'fireworks', 1);
    cue(stampAt + 900, 'organ.victory', 0.9);
  }

  scoreAts.forEach((at, i) => {
    if (good) {
      const step = Math.min(PENTATONIC.length - 1, i + Math.min(4, input.rallyCount));
      cue(at, 'chime.run', 0.8, PENTATONIC[step]);
    }
    cue(at + 450, 'score.flip', 0.6);
  });

  // --- Words ---
  const callCtx: CallContext = {
    outcome,
    batter: result.batter.name,
    pitcher: result.pitcher.name,
    runs,
    tags,
    perspective,
    zone,
    battingTeam: input.teamNames[battingSide],
    seed,
  };
  const color = boothColor(callCtx);
  const call = color ? `${playCall(callCtx)} ${color}` : playCall(callCtx);
  const voiceText = voiceCall(callCtx, tier, good);

  // --- Inning and game transitions ---
  const halfInningEnded = !next.isGameOver && (next.isTopOfInning !== prev.isTopOfInning || next.inning !== prev.inning);
  const gameOver = !!next.isGameOver;
  let bumper: Bumper | null = null;
  if (halfInningEnded) {
    const runsThisHalf = next.inningScores?.[prev.inning - 1]?.[battingSide] ?? 0;
    const left = prev.bases.filter(Boolean).length;
    const nextBattingSide: Side = next.isTopOfInning ? 0 : 1;
    const stretch = prev.inning === 7 && prev.isTopOfInning;
    bumper = {
      title: stretch ? 'Seventh-inning stretch' : `${prev.isTopOfInning ? 'Middle' : 'End'} of the ${ordinal(prev.inning)}`,
      sub: [
        `${runsThisHalf} ${runsThisHalf === 1 ? 'run' : 'runs'}`,
        left ? `${left} left on` : null,
        nextBattingSide === viewerSide ? 'Your at-bat' : `${input.teamNames[nextBattingSide]} batting`,
      ]
        .filter(Boolean)
        .join(' · '),
      stretch,
    };
  }

  return {
    id: `${seed}-${prev.inning}-${prev.isTopOfInning ? 't' : 'b'}-${prev.currentBatterIndex}`,
    outcome,
    dice,
    total,
    battingSide,
    perspective,
    good,
    tier,
    tags,
    headline: headlineFor(outcome, tags, perspective, seed),
    subline: sublineFor(input, tags, good, perspective),
    stampInk: stampInkFor(outcome, tags, good, perspective),
    teaseMs,
    ball: { ...ball, durationMs: t(ball.durationMs), then: ball.then && { ...ball.then, durationMs: t(ball.then.durationMs) } },
    runners,
    runs,
    confetti: good ? CONFETTI[tier] : 0,
    shake: good ? SHAKE[tier] : outcome === 'homeRun' ? 1 : 0,
    flash: good && tier >= 2 ? (tier === 2 ? 'var(--color-yellow)' : 'var(--color-pink)') : null,
    cues: cues.sort((a, b) => a.at - b.at),
    voice: voiceText ? { text: voiceText, excitement: tier >= 3 ? 2 : tier >= 2 ? 1 : 0 } : null,
    call,
    durationMs: t(settleAt),
    pace,
    prev,
    next,
    halfInningEnded,
    gameOver,
    bumper,
    haptic: good ? HAPTICS[tier] : tier >= 2 ? HAPTIC_BAD : [],
    batterName: result.batter.name,
    beats: {
      pitchMs: t(pitchMs),
      contactAt: t(contactAt),
      landAt: t(landAt),
      throwArrive: throwArrive === null ? null : t(throwArrive),
      stampAt: t(stampAt),
      runnersAt: t(runnersAt),
      legMs: t(legMs),
      scoreAts: scoreAts.map(t),
    },
  };
}
