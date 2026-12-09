/**
 * The manager's points ride the show (docs/ARCADE-MANAGER.md): the server
 * answers with the play and its pay-out at once, but the screen must not show
 * the points before the play has landed (GAME-FEEL H2).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayManager } from '../../types';
import { useShowStore } from '../showStore';
import { simPlay, simState } from '../sim';

const PAID: PlayManager = {
  call: { kind: 'greenLight', grade: 'perfect' },
  events: [
    { label: 'Perfect call', points: 60, kind: 'call' },
    { label: 'Single', points: 10, kind: 'baseball' },
    { label: 'Missed sign', points: 0, kind: 'call' },
  ],
  points: 70,
};

function start(points = 100) {
  // Bottom of the 3rd, the viewer's club at bat: no opener, no walk-up needed
  const prev = simState({ inning: 3, isTopOfInning: false, outs: 1 });
  useShowStore.getState().init({ state: prev, viewerSide: 1, teamNames: ['Yankees', 'Legends'], points });
  return prev;
}

describe('manager points in the show', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    useShowStore.getState().reset();
    vi.useRealTimers();
  });

  it('holds the points and the pop back until the play is stamped', () => {
    const prev = start();
    const store = useShowStore.getState();
    store.launch('mine');
    store.enqueue({ ...simPlay(prev, 'single', { dice: [3, 4], turnIndex: 7 }), manager: PAID } as never);

    expect(useShowStore.getState().busy).toBe(true);
    expect(useShowStore.getState().points).toBe(100);
    expect(useShowStore.getState().pop).toBeNull();

    vi.runAllTimers();

    const after = useShowStore.getState();
    expect(after.busy).toBe(false);
    expect(after.points).toBe(170);
    expect(after.pop?.events.map((event) => event.label)).toEqual(['Perfect call', 'Single']);
    expect(after.calls[0].callGrade).toBe('perfect');
  });

  it('counts the points when the show is skipped', () => {
    const prev = start();
    const store = useShowStore.getState();
    store.launch('mine');
    store.enqueue({ ...simPlay(prev, 'single', { dice: [3, 4], turnIndex: 7 }), manager: PAID } as never);
    useShowStore.getState().skip();

    expect(useShowStore.getState().busy).toBe(false);
    expect(useShowStore.getState().points).toBe(170);
  });

  it('clears the pop when the next play pays nothing', () => {
    const prev = start();
    const first = simPlay(prev, 'single', { dice: [3, 4], turnIndex: 7 });
    useShowStore.getState().launch('mine');
    useShowStore.getState().enqueue({ ...first, manager: PAID } as never);
    vi.runAllTimers();
    useShowStore.getState().launch('mine');
    useShowStore.getState().enqueue({ ...simPlay(first.newState, 'groundOut', { dice: [1, 2], turnIndex: 8 }), manager: { events: [], points: 0 } } as never);
    vi.runAllTimers();

    expect(useShowStore.getState().pop).toBeNull();
    expect(useShowStore.getState().points).toBe(170);
  });

  it('follows the truth between shows, never during one', () => {
    const prev = start();
    useShowStore.getState().syncPoints(140);
    expect(useShowStore.getState().points).toBe(140);

    useShowStore.getState().launch('mine');
    useShowStore.getState().enqueue(simPlay(prev, 'flyOut', { dice: [2, 2], turnIndex: 7 }) as never);
    useShowStore.getState().syncPoints(999);
    expect(useShowStore.getState().points).toBe(140);
  });

  it('bills the opener with the pennant-chase stage', () => {
    useShowStore.getState().init({ state: simState({ inning: 1, isTopOfInning: true, currentBatterIndex: 0, inningScores: [] }), viewerSide: 1, teamNames: ['Yankees', 'Legends'], billing: 'Game 4 of 9 · Dog Days' });
    expect(useShowStore.getState().bumper).toMatchObject({ opener: true, kicker: 'Game 4 of 9 · Dog Days' });
  });
});
