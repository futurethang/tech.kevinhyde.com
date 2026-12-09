/**
 * Shared types for the gameplay show: what the director plans and the
 * show store plays. See docs/GAME-FEEL.md for the rules behind them.
 */

import type { GameState, OutcomeType, PlayManager } from '../types';
import type { CueId } from './audio/cueIds';

/** 0 visitor, 1 home: the index used by scores and inningScores */
export type Side = 0 | 1;

/** Reward tier, 0 routine → 4 legendary (GAME-FEEL §2) */
export type Tier = 0 | 1 | 2 | 3 | 4;

/** Who is rolling, relative to the person holding the phone */
export type Perspective = 'offense' | 'defense';

/** How fast the show runs: your own roll, the opponent's, CPU on fast, catching up */
export type Pace = 'mine' | 'theirs' | 'fast' | 'catchup';

/** "theirs" plays at full length: the other side's at-bats get their moment too (GAME-FEEL R2) */
export const PACE_SCALE: Record<Pace, number> = {
  mine: 1,
  theirs: 1,
  fast: 0.35,
  catchup: 0.5,
};

export type MomentTag =
  | 'grandSlam'
  | 'walkOff'
  | 'goAhead'
  | 'tying'
  | 'leadChange'
  | 'twoOutRbi'
  | 'lateClose'
  | 'multiRun'
  | 'nearMiss'
  | 'luckyBreak'
  | 'punchout'
  | 'inningEnd'
  | 'escape'
  /** The half ended with three straight outs */
  | 'oneTwoThree'
  | 'stranded'
  | 'gameOver'
  | 'hotBat'
  | 'rally';

/** Field coordinates, in the Field SVG's units */
export interface Point {
  x: number;
  y: number;
}

export type BallKind = 'pitch' | 'grounder' | 'liner' | 'fly' | 'homer';

export interface BallFlight {
  kind: BallKind;
  from: Point;
  to: Point;
  /** Peak height of the arc above the straight line, in field units */
  arc: number;
  durationMs: number;
  /** Where the ball goes next: a throw to first, or off the screen */
  then?: { to: Point; durationMs: number; kind: 'throw' | 'gone' };
  /** A fielder catches or picks it up at `to` */
  caught: boolean;
}

/** One runner's trip along the base paths. Base 0 is home, 1–3 the bases, 4 = scored. */
export interface RunnerMove {
  /** Where the runner starts: 0 = the batter at the plate */
  from: 0 | 1 | 2 | 3;
  /** Where they end: 4 means they score */
  to: 1 | 2 | 3 | 4;
}

export interface CueCall {
  /** ms after the reveal starts */
  at: number;
  cue: CueId;
  /** 0–1, scales the cue's loudness */
  gain?: number;
  /** Semitones, for chimes on the ladder */
  pitch?: number;
}

export interface VoiceLine {
  text: string;
  /** 0 calm, 1 lively, 2 losing it */
  excitement: 0 | 1 | 2;
}

export interface Bumper {
  title: string;
  sub: string;
  /** Plays "Take Me Out to the Ball Game" */
  stretch?: boolean;
  /** The first pitch: "Play ball!" */
  opener?: boolean;
  /** A small line over the title: what tonight's game is */
  kicker?: string;
}

export interface Show {
  id: string;
  outcome: OutcomeType;
  dice: [number, number];
  total: number;
  battingSide: Side;
  perspective: Perspective;
  /** Good news for the viewer */
  good: boolean;
  tier: Tier;
  tags: MomentTag[];
  headline: string;
  subline: string | null;
  /** CSS colour for the stamp */
  stampInk: string;
  /** Lock die 2 this long after die 1, in ms; longer than the default means a tease */
  teaseMs: number | null;
  ball: BallFlight | null;
  runners: RunnerMove[];
  runs: number;
  confetti: number;
  /** Press slip strength */
  shake: 0 | 1 | 2 | 3;
  flash: string | null;
  cues: CueCall[];
  voice: VoiceLine | null;
  /** The written play-by-play line */
  call: string;
  /** Reveal → settle, already scaled by pace */
  durationMs: number;
  pace: Pace;
  prev: GameState;
  next: GameState;
  halfInningEnded: boolean;
  gameOver: boolean;
  bumper: Bumper | null;
  /** Haptic pattern for the reveal */
  haptic: number[];
  /** Full name, as the server reports it */
  batterName: string;
  /** When things happen, in ms after the reveal starts, already scaled by pace */
  beats: ShowBeats;
  /** The manager's call on this play and the points it paid (games against the computer) */
  manager?: PlayManager;
}

export interface ShowBeats {
  /** The pitch is in the air until this; contact or the catch at `contactAt` */
  pitchMs: number;
  contactAt: number;
  /** The ball lands, is caught, or clears the fence */
  landAt: number;
  /** A throw to first arrives */
  throwArrive: number | null;
  stampAt: number;
  runnersAt: number;
  /** Time per base for each runner */
  legMs: number;
  /** When each run crosses the plate, in order */
  scoreAts: number[];
}
