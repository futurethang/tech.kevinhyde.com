import { describe, expect, it } from 'vitest';
import type { GameState, OutcomeType } from '../../types';
import { basesAfter, maxRunsAtStake, runnerMoves } from '../bases';
import { diceCallout, isFirstPitch, momentTags, openerBumper, planShow, teaseChance, tierFor, TIER_BUDGET_MS, type PlanInput } from '../director';
import { ADVANCE, simPlay, simState, type Bases } from '../sim';
import { tensionFor } from '../tension';
import type { Side } from '../types';

const state = simState;
const play = (prev: GameState, outcome: OutcomeType, dice: [number, number] = [3, 4], turnIndex = 1) =>
  simPlay(prev, outcome, { dice, turnIndex });

function input(prev: GameState, outcome: OutcomeType, opts: Partial<PlanInput> & { dice?: [number, number]; turn?: number } = {}): PlanInput {
  return {
    result: play(prev, outcome, opts.dice, opts.turn),
    prev,
    viewerSide: (opts.viewerSide ?? 1) as Side,
    pace: opts.pace ?? 'mine',
    teamNames: ['Mariners', 'Yankees'],
    rallyCount: opts.rallyCount ?? 0,
    batterLine: opts.batterLine,
  };
}

describe('runner paths (mirror the server)', () => {
  const ALL: Bases[] = [];
  for (let i = 0; i < 8; i++) ALL.push([!!(i & 1), !!(i & 2), !!(i & 4)]);
  const OUTCOMES: OutcomeType[] = ['homeRun', 'triple', 'double', 'single', 'walk', 'strikeout', 'groundOut', 'flyOut'];

  for (const outcome of OUTCOMES) {
    it(`${outcome}: every base state ends where the server puts it`, () => {
      for (const bases of ALL) {
        const moves = runnerMoves(bases, outcome);
        const expected = ADVANCE[outcome](bases);
        expect(basesAfter(bases, moves)).toEqual(expected.bases);
        expect(moves.filter((m) => m.to === 4).length).toBe(expected.runs);
      }
    });
  }

  it('lists the lead runner first so runs cross in order', () => {
    const moves = runnerMoves([true, true, true], 'homeRun');
    expect(moves.map((m) => m.from)).toEqual([3, 2, 1, 0]);
  });

  it('counts what one swing can bring in', () => {
    expect(maxRunsAtStake([false, false, false])).toBe(1);
    expect(maxRunsAtStake([true, true, true])).toBe(4);
  });
});

describe('tension ladder', () => {
  it('is calm with the bases empty early', () => {
    expect(tensionFor(state()).level).toBe(0);
  });
  it('builds with a runner on', () => {
    expect(tensionFor(state({ bases: [true, false, false] })).level).toBe(1);
  });
  it('is pressure with a runner in scoring position', () => {
    const t = tensionFor(state({ bases: [false, true, false] }));
    expect(t.level).toBe(2);
    expect(t.label).toMatch(/scoring position/i);
  });
  it('peaks with the bases loaded and shows the grand slam', () => {
    const t = tensionFor(state({ bases: [true, true, true] }));
    expect(t.level).toBe(3);
    expect(t.label).toMatch(/grand slam/i);
    expect(t.atStake).toBe(4);
  });
  it('peaks on a walk-off chance', () => {
    const t = tensionFor(state({ inning: 9, isTopOfInning: false, scores: [3, 2], bases: [true, false, false] }));
    expect(t.level).toBe(3);
    expect(t.label).toMatch(/walk-off/i);
  });
  it('names the tying run at the plate late and close', () => {
    const t = tensionFor(state({ inning: 8, isTopOfInning: true, scores: [2, 4], bases: [true, false, false] }));
    expect(t).toMatchObject({ level: 3, label: 'Tying run at the plate' });
  });
});

describe('perspective (GAME-FEEL §3)', () => {
  it('a hit in your at-bat is good for you', () => {
    const show = planShow(input(state(), 'single'));
    expect(show.perspective).toBe('offense');
    expect(show.good).toBe(true);
  });
  it("an out in their at-bat is good for you", () => {
    const show = planShow(input(state({ isTopOfInning: true }), 'strikeout'));
    expect(show.perspective).toBe('defense');
    expect(show.good).toBe(true);
    expect(show.tags).toContain('punchout');
    expect(show.tier).toBeGreaterThanOrEqual(1);
  });
  it("their hit gets gravity, not celebration", () => {
    const show = planShow(input(state({ isTopOfInning: true }), 'homeRun'));
    expect(show.good).toBe(false);
    expect(show.confetti).toBe(0);
    expect(show.flash).toBeNull();
    expect(show.cues.map((c) => c.cue)).toContain('crowd.groan');
    expect(show.cues.map((c) => c.cue)).not.toContain('horn.homer');
  });
  it('a loss is never longer than the same play as a win (P9)', () => {
    const win = planShow(input(state(), 'homeRun'));
    const loss = planShow(input(state({ isTopOfInning: true }), 'homeRun'));
    expect(loss.durationMs).toBeLessThanOrEqual(win.durationMs);
  });
});

describe('reward tiers (GAME-FEEL §2)', () => {
  it('ranks the base plays', () => {
    expect(planShow(input(state(), 'groundOut')).tier).toBe(0);
    expect(planShow(input(state(), 'walk')).tier).toBe(1);
    expect(planShow(input(state(), 'single')).tier).toBe(1);
    expect(planShow(input(state(), 'double')).tier).toBe(2);
    // A home team already ahead: the solo shot isn't go-ahead
    expect(planShow(input(state({ scores: [0, 2] }), 'homeRun')).tier).toBe(3);
  });
  it('a grand slam is legendary', () => {
    const show = planShow(input(state({ bases: [true, true, true] }), 'homeRun'));
    expect(show.tags).toContain('grandSlam');
    expect(show.tier).toBe(4);
    expect(show.headline).toBe('Grand slam!');
    expect(show.runs).toBe(4);
  });
  it('a walk-off is legendary, whatever the hit', () => {
    const prev = state({ inning: 9, isTopOfInning: false, scores: [3, 3], bases: [false, false, true] });
    const show = planShow(input(prev, 'single'));
    expect(show.tags).toContain('walkOff');
    expect(show.tier).toBe(4);
    expect(show.gameOver).toBe(true);
    expect(show.headline).toBe('Walk-off!');
  });
  it('escalates by one step early in the game', () => {
    const prev = state({ scores: [1, 0], outs: 2, bases: [false, true, true] });
    const show = planShow(input(prev, 'single'));
    expect(show.tags).toEqual(expect.arrayContaining(['tying', 'twoOutRbi']));
    expect(show.tier).toBe(2);
    const dbl = planShow(input(prev, 'double'));
    expect(dbl.tags).toEqual(expect.arrayContaining(['multiRun', 'leadChange', 'twoOutRbi']));
    expect(dbl.tier).toBe(3);
  });
  it('escalates by two late and close, but only overrides reach tier 4', () => {
    expect(tierFor('single', ['multiRun', 'goAhead', 'twoOutRbi', 'lateClose'], 'offense')).toBe(3);
    expect(tierFor('double', ['multiRun', 'goAhead', 'lateClose'], 'offense')).toBe(3);
    expect(tierFor('homeRun', ['multiRun'], 'offense')).toBe(3);
  });
  it('a go-ahead homer late and close is legendary', () => {
    const prev = state({ inning: 8, scores: [3, 2], bases: [true, false, false] });
    const show = planShow(input(prev, 'homeRun'));
    expect(show.tags).toEqual(expect.arrayContaining(['leadChange', 'lateClose']));
    expect(show.tier).toBe(4);
  });
  it('a solo homer to break a tie early is a jackpot, not a legend', () => {
    expect(planShow(input(state(), 'homeRun')).tier).toBe(3);
  });
  it('scales celebration with the tier', () => {
    const shows = (['single', 'double', 'homeRun'] as OutcomeType[]).map((o) => planShow(input(state(), o)));
    expect(shows[0].confetti).toBeLessThan(shows[1].confetti);
    expect(shows[1].confetti).toBeLessThan(shows[2].confetti);
    expect(shows[2].shake).toBeGreaterThan(shows[0].shake);
    expect(shows[2].durationMs).toBeGreaterThanOrEqual(TIER_BUDGET_MS[3]);
  });
});

describe('near miss and lucky break (GAME-FEEL §5)', () => {
  it('frames a high roll that ends in a fly out as robbed', () => {
    const show = planShow(input(state(), 'flyOut', { dice: [6, 5] }));
    expect(show.tags).toContain('nearMiss');
    expect(show.headline).toBe('Robbed!');
    expect(show.cues.map((c) => c.cue)).toContain('crowd.ohh');
  });
  it('a low roll that still finds a hit is a lucky bounce', () => {
    const show = planShow(input(state(), 'single', { dice: [1, 2] }));
    expect(show.tags).toContain('luckyBreak');
  });
  it('a routine out is not a near miss', () => {
    expect(planShow(input(state(), 'flyOut', { dice: [2, 3] })).tags).not.toContain('nearMiss');
  });
});

describe('the tease', () => {
  it('always teases a home run on your roll', () => {
    for (let turn = 0; turn < 20; turn++) {
      expect(planShow(input(state(), 'homeRun', { turn })).teaseMs).not.toBeNull();
    }
  });
  it('sometimes teases an out, so a tease is not a guarantee', () => {
    const teased = Array.from({ length: 200 }, (_, turn) => planShow(input(state(), 'flyOut', { dice: [6, 5], turn })).teaseMs !== null);
    expect(teased.some(Boolean)).toBe(true);
    expect(teased.every(Boolean)).toBe(false);
  });
  it('never teases while catching up', () => {
    expect(teaseChance('homeRun', [], 'offense', 'catchup')).toBe(0);
  });
});

describe('honesty (GAME-FEEL §6)', () => {
  it('shows the server dice, runs and final state, unchanged', () => {
    const prev = state({ bases: [true, false, true] });
    const i = input(prev, 'double', { dice: [5, 6] });
    const show = planShow(i);
    expect(show.dice).toEqual([5, 6]);
    expect(show.total).toBe(11);
    expect(show.runs).toBe(i.result.runsScored);
    expect(show.next).toBe(i.result.newState);
    expect(show.beats.scoreAts).toHaveLength(i.result.runsScored);
  });
  it('is deterministic for the same play', () => {
    const i = input(state({ bases: [true, true, false] }), 'triple', { turn: 42 });
    expect(planShow(i)).toEqual(planShow(i));
  });
});

describe('pacing', () => {
  it('runs opponent and fast plays shorter', () => {
    const mine = planShow(input(state({ isTopOfInning: true }), 'strikeout', { pace: 'mine' }));
    const fast = planShow(input(state({ isTopOfInning: true }), 'strikeout', { pace: 'fast' }));
    expect(fast.durationMs).toBeLessThan(mine.durationMs);
  });
  it('lands every run before the show settles', () => {
    const show = planShow(input(state({ bases: [true, true, true] }), 'homeRun'));
    for (const at of show.beats.scoreAts) expect(at).toBeLessThan(show.durationMs);
  });
});

describe('inning transitions', () => {
  it('ends the half on the third out with a bumper naming who bats next', () => {
    const prev = state({ isTopOfInning: true, outs: 2, bases: [true, true, false] });
    const show = planShow(input(prev, 'strikeout'));
    expect(show.halfInningEnded).toBe(true);
    expect(show.tags).toEqual(expect.arrayContaining(['inningEnd', 'escape']));
    expect(show.headline).toBe('Escape!');
    expect(show.bumper?.sub).toMatch(/your at-bat/i);
  });
  it('celebrates a 1-2-3 inning on defense, and only when nobody reached', () => {
    const clean = state({ isTopOfInning: true, outs: 2 });
    const show = planShow(input(clean, 'flyOut'));
    expect(show.tags).toContain('oneTwoThree');
    expect(show.headline).toBe('1-2-3 inning!');
    expect(show.subline).toMatch(/three up, three down/i);

    // A solo homer earlier this half: bases are empty again, but someone reached
    const scored = state({ isTopOfInning: true, outs: 2, inningScores: [[0, 0], [0, 0], [1, 0]] });
    expect(planShow(input(scored, 'flyOut')).tags).not.toContain('oneTwoThree');

    // No per-inning scores to go on: never guess
    const unknown = state({ isTopOfInning: true, outs: 2, inningScores: undefined });
    expect(planShow(input(unknown, 'flyOut')).tags).not.toContain('oneTwoThree');

    // Your own 1-2-3 half stays short (P9): no extra words
    const mine = state({ isTopOfInning: false, outs: 2 });
    expect(planShow(input(mine, 'flyOut')).subline ?? '').not.toMatch(/three up/i);
  });
  it('calls the seventh-inning stretch', () => {
    const prev = state({ inning: 7, isTopOfInning: true, outs: 2 });
    expect(planShow(input(prev, 'groundOut')).bumper?.stretch).toBe(true);
  });
  it('tags a rally on the third straight baserunner', () => {
    const show = planShow(input(state({ bases: [true, true, false] }), 'single', { rallyCount: 2 }));
    expect(show.tags).toContain('rally');
    expect(show.subline).toMatch(/Rally ×3/);
  });
  it('knows a hot bat', () => {
    const tags = momentTags(input(state(), 'single', { batterLine: { ab: 2, h: 1, hr: 0 } }), 'offense');
    expect(tags).toContain('hotBat');
  });
});

describe('dice callouts', () => {
  it('names pairs, and only pairs', () => {
    expect(diceCallout([1, 1])).toBe('Snake eyes!');
    expect(diceCallout([6, 6])).toBe('Boxcars!');
    expect(diceCallout([3, 3])).toBe('Doubles!');
    expect(diceCallout([3, 4])).toBeNull();
  });
});

describe('the opener', () => {
  const fresh = state({ inning: 1, isTopOfInning: true, currentBatterIndex: 0, lineupIndex: [0, 0], inningScores: [] });

  it('knows the first pitch', () => {
    expect(isFirstPitch(fresh)).toBe(true);
    // An older state without lineup positions falls back to the batter index
    expect(isFirstPitch({ ...fresh, lineupIndex: undefined })).toBe(true);
  });
  it('is gone once anybody has batted', () => {
    // Every first play leaves a mark: an out, a runner, a run, or the lineup moving on
    for (const outcome of ['strikeout', 'walk', 'single', 'homeRun'] as OutcomeType[]) {
      expect(isFirstPitch(play(fresh, outcome).newState)).toBe(false);
    }
    expect(isFirstPitch({ ...fresh, lineupIndex: [1, 0] })).toBe(false);
    expect(isFirstPitch({ ...fresh, isTopOfInning: false })).toBe(false);
    expect(isFirstPitch({ ...fresh, isGameOver: true })).toBe(false);
    expect(isFirstPitch(null)).toBe(false);
  });
  it('bills the visitors first', () => {
    expect(openerBumper(['Mariners', 'Yankees'])).toEqual({ title: 'Play ball!', sub: 'Mariners at Yankees', opener: true });
  });
});
