/**
 * The press slip (GAME-FEEL §9): on a big hit the page's ink plates jolt out
 * of register for a moment. Put the ref on the page's <main>: a transform on
 * anything that holds fixed children would move them too.
 */

import { useEffect, useRef } from 'react';
import { useShowStore } from './showStore';

export function usePressSlip<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const burst = useShowStore((s) => s.burst);
  useEffect(() => {
    const el = ref.current;
    if (!el || !burst?.shake) return;
    el.classList.remove('slip-1', 'slip-2', 'slip-3');
    void el.offsetWidth; // restart the animation
    el.classList.add(`slip-${burst.shake}`);
  }, [burst]);
  return ref;
}
