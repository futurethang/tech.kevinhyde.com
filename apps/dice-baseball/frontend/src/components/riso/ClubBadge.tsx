/**
 * A club patch: the club's short code set in the varsity face on its primary
 * colour, with a band of its second colour. No logos, just type and colour.
 */

import type { Club } from '../../types';

interface ClubBadgeProps {
  club: Pick<Club, 'id' | 'colors'>;
  size?: number;
  className?: string;
}

function readableOn(hex: string): string {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  // Perceived brightness; bright colours get ink, dark ones get paper
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? 'var(--color-ink)' : 'var(--color-paper-light)';
}

export function ClubBadge({ club, size = 56, className = '' }: ClubBadgeProps) {
  const [primary, secondary] = club.colors;
  const letters = club.id.length > 3 ? club.id.slice(0, 3) : club.id;

  return (
    <div
      aria-hidden
      className={`relative shrink-0 border-[2.5px] border-[var(--color-ink)] overflow-hidden grid place-items-center ${className}`}
      style={{ width: size, height: size, background: primary, color: readableOn(primary) }}
    >
      <div className="absolute left-0 right-0 bottom-[16%] h-[14%]" style={{ background: secondary }} />
      <span
        className="relative font-varsity leading-none"
        style={{ fontSize: size * (letters.length > 2 ? 0.3 : 0.38), letterSpacing: '-0.01em' }}
      >
        {letters}
      </span>
    </div>
  );
}
