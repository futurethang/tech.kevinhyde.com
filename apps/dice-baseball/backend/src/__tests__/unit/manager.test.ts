import { describe, it, expect } from 'vitest';
import {
  CALL_TILT,
  bank,
  createManagerState,
  leverage,
  nextMoment,
  scorePlay,
  scoreResult,
  tiltFor,
  type ManagerConfig,
} from '../../services/manager.js';
import { applyTilt, resolveAtBat, OUTCOMES, type GameState, type OutcomeType } from '../../services/game-engine.js';

const config: ManagerConfig = {
  career: true,
  rung: 0,
  season: 1,
  stageName: 'Spring Training',
  cpuTilt: 0,
  battingTilt: 0,
  pitchingTilt: 0,
  momentBudget: 6,
  level: 1,
  ease: 0,
  kinds: ['greenLight', 'moundVisit', 'signs', 'shift'],
};

function state(overrides: Partial<GameState> = {}): GameState {
  return {
    inning: 3,
    isTopOfInning: false,
    outs: 1,
    scores: [0, 0],
    bases: [false, false, false],
    currentBatterIndex: 10,
    ...overrides,
  };
}

describe('leverage', () => {
  it('is zero with nobody on early in the game', () => {
    expect(leverage(state()).score).toBe(0);
  });

  it('rates a runner in scoring position as a big spot', () => {
    const result = leverage(state({ bases: [false, true, false] }));
    expect(result.score).toBeGreaterThanOrEqual(2);
    expect(result.reason).toBe('Ducks on the pond');
    expect(leverage(state({ isTopOfInning: true, bases: [false, true, false] })).reason).toBe('Runner in scoring position');
  });

  it('names a two-out jam and a loaded bag', () => {
    expect(leverage(state({ bases: [false, false, true], outs: 2 })).reason).toBe('Two-out rally');
    expect(leverage(state({ isTopOfInning: true, bases: [false, false, true], outs: 2 })).reason).toBe('Two-out jam');
    expect(leverage(state({ bases: [true, true, true] })).reason).toBe('Bases loaded');
  });

  it('rates every at-bat late in a close game', () => {
    expect(leverage(state({ inning: 8, scores: [3, 2] })).score).toBe(2);
    expect(leverage(state({ inning: 8, scores: [9, 2] })).score).toBe(0);
  });
});

describe('nextMoment', () => {
  it('opens the game with one batting call even with nobody on', () => {
    const manager = createManagerState(config);
    expect(nextMoment(state({ isTopOfInning: true }), manager, 0, 0.5)).toBeNull();
    const moment = nextMoment(state(), manager, 4, 0.5);
    expect(moment).toMatchObject({ id: 4, side: 'batting', kind: 'greenLight', reason: 'Set the tone' });
  });

  it('asks in big spots, for the side the manager is on', () => {
    const manager = { ...createManagerState(config), momentsOffered: 1, lastMomentTurn: 0 };
    const jam = state({ isTopOfInning: true, bases: [false, true, true] });
    expect(nextMoment({ ...jam, inning: 1 }, manager, 10, 0.2)).toBeNull();
    expect(nextMoment(jam, manager, 10, 0.2)).toMatchObject({ side: 'fielding', kind: 'moundVisit' });
    const second = { ...manager, offeredBySide: { batting: 1, fielding: 1 } };
    expect(nextMoment(jam, second, 10, 0.2)?.kind).toBe('shift');
    expect(nextMoment({ ...jam, isTopOfInning: false }, second, 10, 0.2)?.kind).toBe('signs');
    expect(nextMoment(state(), manager, 10, 0.2)).toBeNull();
  });

  it('respects the cooldown, the budget and the end of the game', () => {
    const spot = state({ bases: [false, true, false] });
    const manager = { ...createManagerState(config), momentsOffered: 1, lastMomentTurn: 9 };
    expect(nextMoment(spot, manager, 12, 0.2)).toBeNull();
    expect(nextMoment(spot, manager, 14, 0.2)).not.toBeNull();
    expect(nextMoment({ ...spot, inning: 9 }, { ...manager, momentsOffered: 6 }, 30, 0.2)).toBeNull();
    // Paced: two calls by the 3rd is the limit, however big the spot
    expect(nextMoment(spot, { ...manager, momentsOffered: 2 }, 30, 0.2)).toBeNull();
    expect(nextMoment({ ...spot, inning: 9 }, { ...manager, momentsOffered: 5 }, 30, 0.2)).not.toBeNull();
    expect(nextMoment({ ...spot, isGameOver: true }, manager, 30, 0.2)).toBeNull();
  });

  it('keeps the calls even between batting and fielding until late', () => {
    const jam = state({ isTopOfInning: true, inning: 5, bases: [false, true, true] });
    const lopsided = { ...createManagerState(config), momentsOffered: 2, lastMomentTurn: 0, offeredBySide: { batting: 0, fielding: 2 } };
    expect(nextMoment(jam, lopsided, 20, 0.2)).toBeNull();
    expect(nextMoment({ ...jam, isTopOfInning: false }, lopsided, 20, 0.2)).not.toBeNull();
    expect(nextMoment({ ...jam, inning: 8 }, lopsided, 20, 0.2)).not.toBeNull();
  });

  it('only uses the calls the manager has been taught', () => {
    const manager = createManagerState({ ...config, kinds: ['greenLight', 'moundVisit'] });
    manager.momentsOffered = 1;
    const spot = state({ bases: [false, true, false] });
    expect(nextMoment(spot, manager, 10, 0.2)?.kind).toBe('greenLight');
    expect(nextMoment({ ...spot, isTopOfInning: true }, manager, 10, 0.2)?.kind).toBe('moundVisit');
  });
});

describe('tiltFor', () => {
  it('turns a call toward the manager on both sides of the ball', () => {
    expect(tiltFor(config, true, 'perfect')).toBeCloseTo(CALL_TILT.perfect);
    expect(tiltFor(config, false, 'perfect')).toBeCloseTo(-CALL_TILT.perfect);
    expect(tiltFor(config, true, 'miss')).toBeLessThan(0);
    expect(tiltFor(config, true)).toBe(0);
  });

  it('stacks coaches and the opponent difficulty', () => {
    const tough = { ...config, cpuTilt: 0.06, battingTilt: 0.03, pitchingTilt: 0.015 };
    expect(tiltFor(tough, true)).toBeCloseTo(-0.03);
    expect(tiltFor(tough, false)).toBeCloseTo(0.045);
  });
});

describe('applyTilt', () => {
  const probs = Object.fromEntries(
    (Object.entries(OUTCOMES) as [OutcomeType, { baseProbability: number }][]).map(([key, def]) => [key, def.baseProbability])
  ) as Record<OutcomeType, number>;
  const onBase = (p: Record<OutcomeType, number>) => p.single + p.double + p.triple + p.homeRun + p.walk;
  const total = (p: Record<OutcomeType, number>) => Object.values(p).reduce((a, b) => a + b, 0);

  it('moves a share of the outs to the batter and keeps the total', () => {
    const tilted = applyTilt(probs, 0.2);
    const outs = total(probs) - onBase(probs);
    expect(onBase(tilted)).toBeCloseTo(onBase(probs) + 0.2 * outs);
    expect(total(tilted)).toBeCloseTo(total(probs));
  });

  it('moves a share of the times on base to the pitcher', () => {
    expect(onBase(applyTilt(probs, -0.2))).toBeCloseTo(onBase(probs) * 0.8);
  });

  it('does nothing at zero and is capped', () => {
    expect(applyTilt(probs, 0)).toBe(probs);
    expect(onBase(applyTilt(probs, 5))).toBeCloseTo(onBase(applyTilt(probs, 0.5)));
  });

  it('shows up in resolved at-bats', () => {
    const batter = { avg: 0.25, obp: 0.32, slg: 0.4, ops: 0.72, bb: 50, so: 100, ab: 500 };
    const pitcher = { era: 4, whip: 1.3, kPer9: 8.5, bbPer9: 3, hrPer9: 1.2 };
    const reaches = (tilt: number) => {
      let count = 0;
      for (let i = 0; i < 2000; i++) {
        const outcome = resolveAtBat(batter, pitcher, [3, 4], (i + 0.5) / 2000, undefined, undefined, tilt);
        if (OUTCOMES[outcome].isPositive) count++;
      }
      return count;
    };
    expect(reaches(0.2)).toBeGreaterThan(reaches(0) + 150);
    expect(reaches(-0.2)).toBeLessThan(reaches(0) - 50);
  });
});

describe('scoring', () => {
  it('pays for hits, runs and a perfect call that comes off', () => {
    const events = scorePlay({ outcome: 'double', runsScored: 2, userBatting: true, call: 'perfect', cleanInning: false });
    expect(events.map((e) => e.label)).toEqual(['Perfect call', 'Double', '2 runs score', 'Called it']);
    expect(events.reduce((sum, e) => sum + e.points, 0)).toBe(60 + 20 + 20 + 20);
  });

  it('pays nothing for the computer hitting, but shows a missed call', () => {
    expect(scorePlay({ outcome: 'homeRun', runsScored: 1, userBatting: false, cleanInning: false })).toEqual([]);
    expect(scorePlay({ outcome: 'single', runsScored: 0, userBatting: false, call: 'miss', cleanInning: false })).toEqual([
      { label: 'Missed call', points: 0, kind: 'call' },
    ]);
  });

  it('pays for outs in the field and a clean inning', () => {
    const events = scorePlay({ outcome: 'strikeout', runsScored: 0, userBatting: false, cleanInning: true });
    expect(events).toEqual([
      { label: 'Strikeout', points: 5, kind: 'baseball' },
      { label: 'Zero on the board', points: 20, kind: 'baseball' },
    ]);
    expect(scorePlay({ outcome: 'groundOut', runsScored: 0, userBatting: false, cleanInning: false })).toEqual([]);
    expect(scorePlay({ outcome: 'flyOut', runsScored: 0, userBatting: true, cleanInning: false })).toEqual([]);
  });

  it('pays for the result', () => {
    expect(scoreResult(false, [5, 2], false)).toEqual([{ label: 'Played nine', points: 25, kind: 'result' }]);
    expect(scoreResult(true, [0, 1], true).map((e) => e.label)).toEqual(['Win', 'Shutout', 'Walk-off']);
  });

  it('banks events by kind', () => {
    const manager = createManagerState(config);
    bank(manager, [
      { label: 'Perfect call', points: 60, kind: 'call' },
      { label: 'Double', points: 20, kind: 'baseball' },
    ]);
    expect(manager.points).toBe(80);
    expect(manager.tally).toEqual({ baseball: 20, call: 60, result: 0 });
  });
});
