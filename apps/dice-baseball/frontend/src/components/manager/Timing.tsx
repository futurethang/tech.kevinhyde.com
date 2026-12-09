/**
 * Timing call: a ball runs along the wire; stop it in the sweet spot.
 * Used for both "Green light" (at bat) and "Mound visit" (in the field).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Grade, Moment } from '../../types';
import { audio } from '../../fx/audio/engine';
import { seeded } from './rng';

const SWEEPS = 3;

interface TimingProps {
  moment: Moment;
  /** Ink of the sweet spot */
  ink: string;
  onGrade: (grade: Grade) => void;
}

export function Timing({ moment, ink, onGrade }: TimingProps) {
  const { perfect, good, centre, period } = useMemo(() => {
    const random = seeded(moment.seed);
    const perfect = 0.07 + moment.ease * 0.012 - (moment.level - 1) * 0.006;
    const good = 0.22 + moment.ease * 0.02 - (moment.level - 1) * 0.015;
    return {
      perfect,
      good,
      centre: 0.25 + random() * 0.5,
      period: Math.max(700, 1500 - moment.level * 150),
    };
  }, [moment]);

  const ballRef = useRef<HTMLDivElement>(null);
  const startedAt = useRef(0);
  const [stopped, setStopped] = useState<number | null>(null);
  const [sweepsLeft, setSweepsLeft] = useState(SWEEPS);
  const done = useRef(false);

  /** Where the ball is at a given time; null once it has run out of passes. */
  const positionAt = useCallback(
    (now: number): number | null => {
      const elapsed = now - startedAt.current;
      const sweep = Math.floor(elapsed / period);
      if (sweep >= SWEEPS) return null;
      // Ease in and out of each end, quickest through the middle
      const eased = (1 - Math.cos(((elapsed % period) / period) * Math.PI)) / 2;
      return sweep % 2 === 0 ? eased : 1 - eased;
    },
    [period]
  );

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    const at = positionAt(performance.now());
    setStopped(at ?? -1);
    audio.play(at === null ? 'bat.tock' : 'mitt.pop', { gain: 0.8 });
    const off = at === null ? 1 : Math.abs(at - centre);
    onGrade(off <= perfect / 2 ? 'perfect' : off <= good / 2 ? 'good' : 'miss');
  }, [positionAt, centre, perfect, good, onGrade]);

  // The clock decides the result; frames only paint it
  useEffect(() => {
    startedAt.current = performance.now();
    let frame = 0;
    const paint = (now: number) => {
      if (done.current) return;
      const at = positionAt(now);
      if (at !== null && ballRef.current) ballRef.current.style.left = `${at * 100}%`;
      setSweepsLeft(SWEEPS - Math.min(SWEEPS, Math.floor((now - startedAt.current) / period)));
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    const deadline = setTimeout(finish, period * SWEEPS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
    };
  }, [period, positionAt, finish]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
      event.preventDefault();
      finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  const zone = (width: number) => ({ left: `${(centre - width / 2) * 100}%`, width: `${width * 100}%` });

  return (
    <button
      type="button"
      className="block w-full text-left select-none touch-none"
      onPointerDown={finish}
      data-testid="moment-timing"
      aria-label="Stop the ball in the sweet spot"
    >
      <div className="relative h-24 mx-2">
        {/* The wire */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-12 border-[3px] border-[var(--color-ink)] bg-[var(--color-paper-light)] halftone-fine text-[var(--color-ink)]/15" />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-12 border-x-[3px] border-[var(--color-ink)] bg-[var(--color-yellow)]"
          style={zone(good)}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-16 border-[3px] border-[var(--color-ink)]"
          style={{ ...zone(perfect), background: ink }}
        />
        {/* The ball */}
        <div
          ref={ballRef}
          className="absolute top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[var(--color-ink)] bg-[var(--color-paper-light)] shadow-[3px_3px_0_var(--color-ink)]"
          style={{ left: stopped !== null && stopped >= 0 ? `${stopped * 100}%` : '0%' }}
        >
          <span className="absolute inset-[5px] rounded-full border-x-[2.5px] border-[var(--color-red)]" />
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between font-cond font-extrabold uppercase text-sm">
        <span className="flex items-center gap-1.5" aria-label={`${sweepsLeft} passes left`}>
          {Array.from({ length: SWEEPS }, (_, i) => (
            <span
              key={i}
              className={`h-3 w-6 border-2 border-[var(--color-ink)] ${i < sweepsLeft ? 'bg-[var(--color-ink)]' : ''}`}
            />
          ))}
          <span className="ml-1">Passes</span>
        </span>
        <span className="text-[var(--color-ink-soft)]">Tap anywhere to stop it</span>
      </div>
    </button>
  );
}
