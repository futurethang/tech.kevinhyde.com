/**
 * Dice as slot reels (GAME-FEEL §1, decision log). Each die is a window onto
 * a strip of faces. Spinning, the strip loops; stopping, it decelerates onto
 * the server's face, overshoots and knocks. A tease is the same stop, slowed.
 */

import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { useShowStore } from '../../fx/showStore';
import { prefersReducedMotion } from '../../fx/settings';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

const CYCLES = 3;
const FACE_MS = 62;

function Face({ value, size }: { value: number; size: number }) {
  const pip = size * 0.17;
  return (
    <div className="grid grid-cols-3 grid-rows-3 shrink-0" style={{ width: size, height: size, padding: size * 0.14 }}>
      {PIPS[value].map(([row, col]) => (
        <span
          key={`${row}-${col}`}
          className="rounded-full bg-[var(--color-ink)] place-self-center"
          style={{ gridRow: row + 1, gridColumn: col + 1, width: pip, height: pip }}
        />
      ))}
    </div>
  );
}

interface ReelDieProps {
  value: number;
  spinning: boolean;
  /** Decelerate over this long, starting now (die 2's tease) */
  teaseMs?: number | null;
  lockKey: number;
  size: number;
  fill: string;
  plate: string;
  shaking?: boolean;
  hop?: boolean;
  testId?: string;
}

export function ReelDie({ value, spinning, teaseMs = null, lockKey, size, fill, plate, shaking, hop, testId }: ReelDieProps) {
  const strip = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const loop = useRef<Animation | null>(null);
  const decel = useRef<Animation | null>(null);
  const reduced = prefersReducedMotion();
  const inner = size - 6;

  const restAt = (v: number) => `translateY(${-(v - 1) * inner}px)`;

  /** Where the strip is right now, in px (negative is further along) */
  function currentY(): number {
    const anim = loop.current;
    if (!anim) return -(value - 1) * inner;
    const t = Number(anim.currentTime ?? 0);
    const cycle = 6 * FACE_MS;
    return -((t % cycle) / cycle) * 6 * inner;
  }

  function stopOnto(v: number, ms: number, slow: boolean) {
    const el = strip.current;
    if (!el) return;
    const from = currentY();
    loop.current?.cancel();
    loop.current = null;
    decel.current?.cancel();
    // Land on the face in a later cycle so the strip keeps moving the same way
    const targetIndex = (slow ? 12 : 6) + v - 1;
    const anim = el.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${-targetIndex * inner}px)` }], {
      duration: ms,
      easing: slow ? 'cubic-bezier(0.05, 0.7, 0.2, 1)' : 'cubic-bezier(0.3, 1.45, 0.55, 1)',
      fill: 'forwards',
    });
    decel.current = anim;
    anim.onfinish = () => {
      el.style.transform = restAt(v);
      anim.cancel();
      if (decel.current === anim) decel.current = null;
    };
  }

  // Rest position whenever we're still and nothing is moving
  useLayoutEffect(() => {
    if (!spinning && !decel.current && strip.current) strip.current.style.transform = restAt(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restAt only depends on size
  }, [value, spinning, inner]);

  useEffect(() => {
    const el = strip.current;
    if (!el || reduced) return;
    if (spinning && !teaseMs) {
      if (!loop.current) {
        decel.current?.cancel();
        decel.current = null;
        loop.current = el.animate([{ transform: 'translateY(0px)' }, { transform: `translateY(${-6 * inner}px)` }], {
          duration: 6 * FACE_MS,
          iterations: Infinity,
          easing: 'linear',
        });
      }
      return;
    }
    if (spinning && teaseMs) {
      stopOnto(value, teaseMs, true);
      return;
    }
    if (!spinning && loop.current) stopOnto(value, 210, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stopOnto reads refs
  }, [spinning, teaseMs, reduced, inner]);

  // The knock when a die locks
  useEffect(() => {
    if (!lockKey || reduced || !body.current) return;
    body.current.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.18, 0.82) translateY(3px)', offset: 0.3 },
        { transform: 'scale(0.94, 1.06) translateY(-2px)', offset: 0.6 },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 280, easing: 'ease-out' }
    );
  }, [lockKey, reduced]);

  useEffect(() => () => {
    loop.current?.cancel();
    decel.current?.cancel();
  }, []);

  const motion = shaking ? 'animate-shake' : spinning && hop ? 'animate-reel-hop' : '';

  return (
    <div className={motion} data-testid={testId}>
      <div
        ref={body}
        role="img"
        aria-label={spinning ? 'Die rolling' : `Die showing ${value}`}
        className={`relative overflow-hidden border-[3px] border-[var(--color-ink)] rounded-[22%] ${spinning && teaseMs ? 'animate-tease' : ''}`}
        style={{ width: size, height: size, background: fill, boxShadow: `4px 4px 0 ${plate}` } as CSSProperties}
      >
        {reduced ? (
          spinning ? (
            <span className="absolute inset-0 grid place-items-center font-varsity" style={{ fontSize: size * 0.42 }}>
              ?
            </span>
          ) : (
            <Face value={value} size={inner} />
          )
        ) : (
          <div ref={strip} className="will-change-transform" style={{ transform: restAt(value) }}>
            {Array.from({ length: CYCLES * 6 }, (_, i) => (
              <Face key={i} value={(i % 6) + 1} size={inner} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** The pair in the dock */
export function ReelPair({ size = 54, hidden = false }: { size?: number; hidden?: boolean }) {
  const dice = useShowStore((s) => s.dice);
  const phase = useShowStore((s) => s.phase);
  const shaking = phase === 'windup';
  return (
    <div className={`relative flex items-center gap-3 transition-opacity duration-150 ${hidden ? 'opacity-0' : 'opacity-100'}`} data-testid="dice-pair">
      <ReelDie
        value={dice.faces[0]}
        spinning={dice.spinning[0]}
        lockKey={dice.lockKeys[0]}
        size={size}
        fill="var(--color-yellow)"
        plate="var(--color-pink)"
        shaking={shaking}
        hop
      />
      <ReelDie
        value={dice.faces[1]}
        spinning={dice.spinning[1]}
        teaseMs={dice.teaseMs}
        lockKey={dice.lockKeys[1]}
        size={size}
        fill="var(--color-paper-light)"
        plate="var(--color-blue)"
        shaking={shaking}
        hop
      />
      {dice.total !== null && !dice.spinning[0] && !dice.spinning[1] && (
        <span
          key={dice.rollKey}
          className="absolute -top-3 -right-4 animate-total-pop grid place-items-center h-8 min-w-8 px-1 bg-[var(--color-ink)] text-[var(--color-yellow)] font-varsity text-lg border-2 border-[var(--color-ink)]"
          data-testid="dice-total"
        >
          {dice.total}
        </span>
      )}
      {dice.callout && !dice.spinning[1] && phase !== 'idle' && (
        <span
          key={`c${dice.rollKey}`}
          className="absolute -bottom-3 left-1/2 -translate-x-1/2 animate-callout whitespace-nowrap font-cond font-extrabold uppercase text-xs px-1 bg-[var(--color-pink)] border-2 border-[var(--color-ink)]"
        >
          {dice.callout}
        </span>
      )}
    </div>
  );
}

/** Your roll: the dice thrown big onto the field (GAME-FEEL P3) */
export function DiceStage() {
  const dice = useShowStore((s) => s.dice);
  if (!dice.stage) return null;
  const locked = !dice.spinning[0] && !dice.spinning[1];
  return (
    <div className="absolute left-1/2 top-[54%] z-20 pointer-events-none animate-stage-in" key={dice.rollKey} data-testid="dice-stage">
      <div className="flex items-center gap-5">
        <ReelDie value={dice.faces[0]} spinning={dice.spinning[0]} lockKey={dice.lockKeys[0]} size={92} fill="var(--color-yellow)" plate="var(--color-pink)" hop />
        <ReelDie
          value={dice.faces[1]}
          spinning={dice.spinning[1]}
          teaseMs={dice.teaseMs}
          lockKey={dice.lockKeys[1]}
          size={92}
          fill="var(--color-paper-light)"
          plate="var(--color-blue)"
          hop
        />
      </div>
      {locked && dice.total !== null && (
        <p
          className="mt-3 mx-auto w-max animate-total-pop font-varsity text-4xl px-3 bg-[var(--color-ink)] text-[var(--color-yellow)]"
          style={{ boxShadow: '4px 4px 0 var(--color-pink)' }}
        >
          {dice.total}
        </p>
      )}
      {locked && dice.callout && (
        <p
          className="mt-2 mx-auto w-max animate-callout font-cond font-extrabold uppercase text-lg tracking-wide px-2 bg-[var(--color-pink)] border-[2.5px] border-[var(--color-ink)]"
          style={{ boxShadow: '3px 3px 0 var(--color-ink)' }}
          data-testid="dice-callout"
        >
          {dice.callout}
        </p>
      )}
    </div>
  );
}
