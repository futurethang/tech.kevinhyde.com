/**
 * Manager moments: the few at-bats a game where the player, as the club's
 * manager, makes a call that tilts the dice, plus the points a game pays out.
 *
 * Pure rules only. game-service decides when to ask; career.ts keeps what is
 * earned between games.
 */

import type { GameState, OutcomeType } from './game-engine.js';

export type MomentKind = 'greenLight' | 'signs' | 'shift' | 'moundVisit';
export type Grade = 'perfect' | 'good' | 'miss';
export type PointKind = 'baseball' | 'call' | 'result';

export const MOMENT_KINDS: Record<'batting' | 'fielding', MomentKind[]> = {
  batting: ['greenLight', 'signs'],
  fielding: ['moundVisit', 'shift'],
};

/** How far a call moves the at-bat toward the manager's club. */
export const CALL_TILT: Record<Grade, number> = { perfect: 0.35, good: 0.18, miss: -0.08 };
const CALL_POINTS: Record<Grade, number> = { perfect: 60, good: 30, miss: 0 };
const HIT_POINTS: Partial<Record<OutcomeType, number>> = { single: 10, double: 20, triple: 30, homeRun: 40, walk: 5 };
const HIT_LABELS: Partial<Record<OutcomeType, string>> = {
  single: 'Base hit',
  double: 'Double',
  triple: 'Triple',
  homeRun: 'Home run',
  walk: 'Free pass',
};

/** At-bats that must pass between two moments. */
const COOLDOWN_TURNS = 5;

export interface ManagerConfig {
  /** True when the game counts for the pennant chase. */
  career: boolean;
  rung: number;
  season: number;
  stageName: string;
  /** Share of each at-bat tilted toward the computer's club (may be negative). */
  cpuTilt: number;
  battingTilt: number;
  pitchingTilt: number;
  momentBudget: number;
  /** Puzzle difficulty, 1 (gentle) to 5. */
  level: number;
  /** Scouting upgrade level, 0 to 5: makes every puzzle more forgiving. */
  ease: number;
  kinds: MomentKind[];
}

export interface Moment {
  /** The at-bat this call belongs to (its turn index). */
  id: number;
  kind: MomentKind;
  side: 'batting' | 'fielding';
  reason: string;
  /** Seeds the puzzle so a reload shows the same one. */
  seed: number;
  level: number;
  ease: number;
}

export interface PointEvent {
  label: string;
  points: number;
  kind: PointKind;
}

export interface GameReport {
  won: boolean;
  total: number;
  promoted: boolean;
  pennant: boolean;
  nextStageName: string | null;
}

export interface ManagerState {
  config: ManagerConfig;
  pending: Moment | null;
  momentsOffered: number;
  /** Calls offered on each side of the ball, so the puzzles take turns. */
  offeredBySide: Record<Moment['side'], number>;
  lastMomentTurn: number;
  points: number;
  tally: Record<PointKind, number>;
  calls: Record<Grade | 'skipped', number>;
  report?: GameReport;
}

export function createManagerState(config: ManagerConfig): ManagerState {
  return {
    config,
    pending: null,
    momentsOffered: 0,
    offeredBySide: { batting: 0, fielding: 0 },
    lastMomentTurn: -COOLDOWN_TURNS,
    points: 0,
    tally: { baseball: 0, call: 0, result: 0 },
    calls: { perfect: 0, good: 0, miss: 0, skipped: 0 },
  };
}

export function isGrade(value: unknown): value is Grade {
  return value === 'perfect' || value === 'good' || value === 'miss';
}

/** How much the coming at-bat matters, and the reason shown to the player. */
export function leverage(state: GameState): { score: number; reason: string } {
  // The bottom half is the manager's club at bat: their chance, not their jam
  const batting = !state.isTopOfInning;
  const [first, second, third] = state.bases;
  const risp = second || third;
  const late = state.inning >= 7 && Math.abs(state.scores[0] - state.scores[1]) <= 2;
  const score = (risp ? 2 : 0) + (first ? 1 : 0) + (late ? 2 : 0) + (risp && state.outs === 2 ? 1 : 0);

  let reason = 'Big spot';
  if (first && second && third) reason = 'Bases loaded';
  else if (risp && state.outs === 2) reason = batting ? 'Two-out rally' : 'Two-out jam';
  else if (late && risp) reason = 'Late and close';
  else if (risp) reason = batting ? 'Ducks on the pond' : 'Runner in scoring position';
  else if (late) reason = 'Late and close';
  return { score, reason };
}

/**
 * Decide whether the at-bat about to happen (in `state`, at `turnIndex`) gets
 * a manager moment. The player manages the home club, so the bottom half is
 * theirs to bat.
 */
export function nextMoment(state: GameState, manager: ManagerState, turnIndex: number, random: number): Moment | null {
  if (state.isGameOver) return null;
  const { config } = manager;
  if (manager.momentsOffered >= config.momentBudget) return null;
  if (turnIndex - manager.lastMomentTurn < COOLDOWN_TURNS) return null;
  // Spread the calls over nine innings so some are left for the late ones
  if (state.inning < 9 && manager.momentsOffered >= Math.ceil((state.inning / 9) * config.momentBudget)) return null;

  const side: Moment['side'] = state.isTopOfInning ? 'fielding' : 'batting';
  // The visitors bat first every inning and would take every call; until
  // late in the game neither side may run more than one ahead of the other
  const other = side === 'batting' ? 'fielding' : 'batting';
  if (state.inning < 8 && manager.offeredBySide[side] > manager.offeredBySide[other]) return null;
  const kinds = MOMENT_KINDS[side].filter((kind) => config.kinds.includes(kind));
  if (kinds.length === 0) return null;

  const { score, reason } = leverage(state);
  // Every game opens with one call, so nobody waits five innings for the fun
  const opener = manager.momentsOffered === 0 && side === 'batting';
  if (score < 2 && !opener) return null;

  return {
    id: turnIndex,
    kind: kinds[manager.offeredBySide[side] % kinds.length],
    side,
    reason: score >= 2 ? reason : 'Set the tone',
    seed: Math.floor(random * 1_000_000),
    level: config.level,
    ease: config.ease,
  };
}

/** Engine tilt for one at-bat: positive favours the batter. */
export function tiltFor(config: ManagerConfig, userBatting: boolean, call?: Grade): number {
  const callTilt = call ? CALL_TILT[call] : 0;
  return userBatting
    ? config.battingTilt + callTilt - config.cpuTilt
    : config.cpuTilt - config.pitchingTilt - callTilt;
}

export interface PlayForScoring {
  outcome: OutcomeType;
  runsScored: number;
  userBatting: boolean;
  call?: Grade;
  /** True when this play ended a half inning the manager's club kept scoreless. */
  cleanInning: boolean;
}

/** Points for one at-bat: good baseball by the manager's club, and good calls. */
export function scorePlay(play: PlayForScoring): PointEvent[] {
  const events: PointEvent[] = [];
  const isOut = play.outcome === 'strikeout' || play.outcome === 'groundOut' || play.outcome === 'flyOut';

  if (play.call) {
    const label = play.call === 'perfect' ? 'Perfect call' : play.call === 'good' ? 'Good call' : 'Missed call';
    events.push({ label, points: CALL_POINTS[play.call], kind: 'call' });
  }

  if (play.userBatting) {
    const hit = HIT_POINTS[play.outcome];
    if (hit) events.push({ label: HIT_LABELS[play.outcome]!, points: hit, kind: 'baseball' });
    if (play.runsScored > 0) {
      events.push({ label: play.runsScored === 1 ? 'Run scores' : `${play.runsScored} runs score`, points: play.runsScored * 10, kind: 'baseball' });
    }
    if (play.call === 'perfect' && hit && play.outcome !== 'walk') {
      events.push({ label: 'Called it', points: 20, kind: 'call' });
    }
  } else if (isOut) {
    if (play.outcome === 'strikeout') events.push({ label: 'Strikeout', points: 5, kind: 'baseball' });
    if (play.cleanInning) events.push({ label: 'Zero on the board', points: 20, kind: 'baseball' });
    if (play.call === 'perfect') events.push({ label: 'Called it', points: 20, kind: 'call' });
  }

  return events.filter((event) => event.points > 0 || event.kind === 'call');
}

/** Points for how the game ended. Scores are [computer, manager]. */
export function scoreResult(won: boolean, scores: [number, number], walkOff: boolean): PointEvent[] {
  if (!won) return [{ label: 'Played nine', points: 25, kind: 'result' }];
  const events: PointEvent[] = [{ label: 'Win', points: 150, kind: 'result' }];
  if (scores[0] === 0) events.push({ label: 'Shutout', points: 50, kind: 'result' });
  if (walkOff) events.push({ label: 'Walk-off', points: 50, kind: 'result' });
  return events;
}

/** Add events to the running game total. */
export function bank(manager: ManagerState, events: PointEvent[]): void {
  for (const event of events) {
    manager.points += event.points;
    manager.tally[event.kind] += event.points;
  }
}
