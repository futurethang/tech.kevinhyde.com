/**
 * A printed die: ink keyline, flat ink fill, pips, and an off-register plate.
 */

import type { CSSProperties } from 'react';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

interface DieProps {
  value: number | null;
  /** Shaking while the roll is in flight */
  rolling?: boolean;
  /** Replays the landing animation whenever this changes */
  landKey?: string | number;
  fill?: string;
  plate?: string;
  size?: number;
  delayMs?: number;
  className?: string;
}

export function Die({
  value,
  rolling = false,
  landKey,
  fill = 'var(--color-yellow)',
  plate = 'var(--color-pink)',
  size = 64,
  delayMs = 0,
  className = '',
}: DieProps) {
  const pips = value ? PIPS[value] : [];
  const pip = size * 0.16;

  return (
    <div
      key={rolling ? 'rolling' : landKey}
      role="img"
      aria-label={value ? `Die showing ${value}` : 'Die'}
      className={`relative border-[3px] border-[var(--color-ink)] rounded-[22%] grid grid-cols-3 grid-rows-3 ${
        rolling ? 'animate-shake' : value ? 'animate-tumble' : ''
      } ${className}`}
      style={
        {
          width: size,
          height: size,
          padding: size * 0.12,
          background: fill,
          boxShadow: `4px 4px 0 ${plate}`,
          animationDelay: rolling ? `${delayMs / 2}ms` : `${delayMs}ms`,
        } as CSSProperties
      }
    >
      {rolling ? (
        <span className="col-span-3 row-span-3 grid place-items-center font-varsity" style={{ fontSize: size * 0.42 }}>
          ?
        </span>
      ) : (
        pips.map(([row, col]) => (
          <span
            key={`${row}-${col}`}
            className="rounded-full bg-[var(--color-ink)] place-self-center"
            style={{ gridRow: row + 1, gridColumn: col + 1, width: pip, height: pip }}
          />
        ))
      )}
    </div>
  );
}

export function DicePair({
  roll,
  rollId,
  rolling,
  size = 64,
}: {
  roll: [number, number] | null;
  /** Changes with every new roll so identical rolls still animate */
  rollId?: string | number;
  rolling?: boolean;
  size?: number;
}) {
  const key = rollId ?? (roll ? roll.join('-') : 'none');
  return (
    <div className="flex items-center gap-4" data-testid="dice-pair">
      <Die value={roll?.[0] ?? null} rolling={rolling} landKey={key} size={size} />
      <Die
        value={roll?.[1] ?? null}
        rolling={rolling}
        landKey={key}
        size={size}
        fill="var(--color-paper-light)"
        plate="var(--color-blue)"
        delayMs={90}
      />
    </div>
  );
}
