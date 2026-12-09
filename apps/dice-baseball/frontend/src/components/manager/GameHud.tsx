/**
 * In-game manager furniture: the stage ribbon with calls left, the running
 * points total, the pops that fly up when a play pays out, and the clubhouse
 * report at the final out.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameReport, ManagerState, PointEvent } from '../../types';

const KIND_INK: Record<PointEvent['kind'], string> = {
  baseball: 'var(--color-yellow)',
  call: 'var(--color-pink)',
  result: 'var(--color-green)',
};

/** Points total that bumps whenever it grows. */
export function PointsChip({ points }: { points: number }) {
  return (
    <span
      className="inline-flex items-baseline gap-1 px-2 py-0.5 bg-[var(--color-ink)] text-[var(--color-yellow)] font-cond font-extrabold tabular"
      aria-label={`${points} points`}
      data-testid="game-points"
    >
      <span key={points} className="inline-block animate-bump text-xl leading-none">
        {points}
      </span>
      <span className="text-xs uppercase tracking-wider text-[var(--color-paper-dark)]">pts</span>
    </span>
  );
}

export function StageRibbon({ manager, opponent, children }: { manager: ManagerState; opponent: string; children?: ReactNode }) {
  const left = Math.max(0, manager.config.momentBudget - manager.momentsOffered);
  return (
    <div className="flex items-center justify-between gap-3 mb-2 font-cond font-extrabold uppercase text-sm">
      <span className="truncate">
        <span className="px-1.5 py-0.5 mr-2 bg-[var(--color-pink)] border-2 border-[var(--color-ink)]">{manager.config.stageName}</span>
        <span className="text-[var(--color-ink-soft)]">vs {opponent}</span>
      </span>
      <span className="shrink-0 flex items-center gap-1" aria-label={`${left} manager calls left`}>
        {Array.from({ length: manager.config.momentBudget }, (_, i) => (
          <span
            key={i}
            className={`h-3 w-3 rotate-45 border-2 border-[var(--color-ink)] ${i < left ? 'bg-[var(--color-yellow)]' : ''}`}
          />
        ))}
        {children && <span className="ml-2">{children}</span>}
      </span>
    </div>
  );
}

/** The points a play just paid, stacked and floating up off the field. */
export function PointPops({ pop }: { pop: { key: string; events: PointEvent[] } | null }) {
  if (!pop) return null;
  return (
    <div key={pop.key} className="absolute inset-x-0 bottom-[24%] z-20 grid gap-1.5 justify-items-center pointer-events-none" aria-hidden data-testid="game-point-pops">
      {pop.events.map((event, i) => (
        <span
          key={event.label}
          className="animate-point-pop px-2 py-0.5 border-[2.5px] border-[var(--color-ink)] font-cond font-extrabold uppercase text-base whitespace-nowrap"
          style={{ background: KIND_INK[event.kind], boxShadow: '3px 3px 0 var(--color-ink)', animationDelay: `${250 + i * 160}ms` } as CSSProperties}
        >
          +{event.points} {event.label}
        </span>
      ))}
    </div>
  );
}

function useCountUp(target: number, ms = 1100): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

const ROWS: Array<{ kind: PointEvent['kind']; label: string }> = [
  { kind: 'baseball', label: 'Good baseball' },
  { kind: 'call', label: 'Manager calls' },
  { kind: 'result', label: 'Final score' },
];

/** The post-game clubhouse report: where the points came from and what's next. */
export function ClubhouseReport({ manager, report }: { manager: ManagerState; report?: GameReport }) {
  const total = useCountUp(manager.points);
  const most = Math.max(1, ...ROWS.map((row) => manager.tally[row.kind]));
  const calls = manager.calls;
  const made = calls.perfect + calls.good + calls.miss;

  return (
    <section className="plate p-4" style={{ '--plate': 'var(--color-yellow)' } as CSSProperties} data-testid="clubhouse-report">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-varsity text-2xl leading-none" style={{ textTransform: 'none' }}>
          Clubhouse report
        </h2>
        <p className="font-varsity text-4xl leading-none tabular" data-testid="report-total">
          {total}
          <span className="ml-1 font-cond font-extrabold text-base uppercase text-[var(--color-ink-soft)]">pts</span>
        </p>
      </div>

      <ul className="mt-4 grid gap-2.5">
        {ROWS.map((row, i) => (
          <li key={row.kind} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2 font-cond font-extrabold uppercase">
            <span className="text-sm">{row.label}</span>
            <span className="h-4 border-2 border-[var(--color-ink)] bg-[var(--color-paper)]">
              <span
                className="block h-full animate-count-fill"
                style={{
                  width: `${(manager.tally[row.kind] / most) * 100}%`,
                  background: KIND_INK[row.kind],
                  animationDelay: `${200 + i * 180}ms`,
                }}
              />
            </span>
            <span className="text-right tabular text-lg">{manager.tally[row.kind]}</span>
          </li>
        ))}
      </ul>

      {made + calls.skipped > 0 && (
        <p className="mt-4 pt-3 border-t-2 border-dashed border-[var(--color-ink)]/40 font-cond font-bold uppercase text-sm text-[var(--color-ink-soft)]">
          Your calls:
          <span className="ml-2 text-[var(--color-ink)]">{calls.perfect} perfect</span>
          <span className="mx-1.5">·</span>
          <span className="text-[var(--color-ink)]">{calls.good} good</span>
          <span className="mx-1.5">·</span>
          <span>{calls.miss} missed</span>
          {calls.skipped > 0 && (
            <>
              <span className="mx-1.5">·</span>
              <span>{calls.skipped} passed up</span>
            </>
          )}
        </p>
      )}

      {report?.pennant ? (
        <p className="mt-4 p-3 bg-[var(--color-pink)] border-[2.5px] border-[var(--color-ink)] font-varsity text-xl text-center animate-stamp" style={{ textTransform: 'none' }}>
          World champions! A pennant for the clubhouse.
        </p>
      ) : report?.promoted && report.nextStageName ? (
        <p className="mt-4 p-3 bg-[var(--color-green)] border-[2.5px] border-[var(--color-ink)] font-cond font-extrabold uppercase text-lg text-center" data-testid="report-promoted">
          Moving up <span className="mx-1">→</span>
          <span className="font-varsity normal-case" style={{ textTransform: 'none' }}>
            {report.nextStageName}
          </span>
        </p>
      ) : manager.config.career && report && !report.won ? (
        <p className="mt-4 p-3 border-[2.5px] border-dashed border-[var(--color-ink)] font-cond font-extrabold uppercase text-center">
          Still at {manager.config.stageName}. Spend your points and go again.
        </p>
      ) : null}
    </section>
  );
}
