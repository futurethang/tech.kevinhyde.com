/**
 * The matchup, in the field's empty corners: the batter in foul ground off
 * third, the pitcher off first. Sized in container units so they fit beside
 * the infield on any phone, and drawn under every show (stamps, dice and
 * bumpers cover them).
 */

import type { ReactNode } from 'react';
import type { MLBPlayer } from '../../types';
import type { BatterLine } from '../../fx/director';

/** First name small, last name big; a suffix stays with the last name */
function splitName(full: string | undefined): [string, string] {
  if (!full) return ['', '—'];
  const parts = full.trim().split(/\s+/);
  if (parts.length === 1) return ['', parts[0]];
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts[parts.length - 1]);
  const lastAt = suffix && parts.length > 2 ? parts.length - 2 : parts.length - 1;
  return [parts.slice(0, lastAt).join(' '), parts.slice(lastAt).join(' ')];
}

function rate(n: number, digits: number): string {
  return n.toFixed(digits).replace(/^0/, '');
}

function batterStats(player: MLBPlayer | null, today: BatterLine | undefined): [string, string] {
  const b = player?.battingStats;
  const season: [string, string] = b ? [`${rate(b.avg, 3)} AVG`, `${rate(b.ops, 3)} OPS`] : ['League', 'average'];
  if (!today || today.ab === 0) return season;
  return [`${today.h}-for-${today.ab} today`, today.hr ? `${today.hr} HR` : season[1]];
}

function pitcherStats(player: MLBPlayer | null): [string, string] {
  const p = player?.pitchingStats;
  return p ? [`${p.era.toFixed(2)} ERA`, `${p.whip.toFixed(2)} WHIP`] : ['League', 'average'];
}

interface CardProps {
  side: 'left' | 'right';
  label: string;
  labelInk: string;
  name: string | undefined;
  stats: [string, string];
  badge?: ReactNode;
  testId: string;
}

function Card({ side, label, labelInk, name, stats, badge, testId }: CardProps) {
  const [first, last] = splitName(name);
  return (
    <div
      className={`absolute bottom-0 ${side === 'left' ? 'left-0 text-left' : 'right-0 text-right'} w-[29cqw] pointer-events-none`}
      data-testid={testId}
    >
      <div
        key={name}
        className="relative border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper-light)] px-[2cqw] py-[1.6cqw] animate-walk-up"
        style={{ boxShadow: '3px 3px 0 var(--color-ink)' }}
      >
        {badge}
        <p
          className="font-cond font-extrabold uppercase tracking-[0.14em] leading-none text-[max(9px,min(2.6cqw,12px))]"
          style={{ color: labelInk }}
        >
          {label}
        </p>
        <p className="mt-[1cqw] font-cond font-bold uppercase leading-none truncate text-[max(10px,min(3.2cqw,14px))]">
          {first || ' '}
        </p>
        <p className="font-cond font-extrabold uppercase leading-[1.05] truncate text-[max(14px,min(5.2cqw,22px))]">{last}</p>
        <p className="mt-[0.8cqw] text-[var(--color-ink-soft)] tabular leading-tight text-[max(10px,min(3.2cqw,13px))] truncate">{stats[0]}</p>
        <p className="text-[var(--color-ink-soft)] tabular leading-tight text-[max(10px,min(3.2cqw,13px))] truncate">{stats[1]}</p>
      </div>
    </div>
  );
}

interface MatchupProps {
  batter: MLBPlayer | null;
  pitcher: MLBPlayer | null;
  /** The batter's line in this game */
  today?: BatterLine;
  /** Ink of the side at bat */
  battingInk: string;
}

export function Matchup({ batter, pitcher, today, battingInk }: MatchupProps) {
  const hot = !!today && today.h >= 2;
  return (
    <>
      <Card
        side="left"
        label="At bat"
        labelInk={battingInk}
        name={batter?.fullName}
        stats={batterStats(batter, today)}
        testId="game-batter"
        badge={
          hot && (
            <span
              className="absolute -top-[2.6cqw] right-[1.5cqw] px-1 font-cond font-extrabold uppercase leading-tight text-[max(9px,min(2.6cqw,12px))] bg-[var(--color-pink)] border-[1.5px] border-[var(--color-ink)] animate-meter-blink"
              data-testid="hot-bat"
            >
              On fire
            </span>
          )
        }
      />
      <Card
        side="right"
        label="Pitching"
        labelInk="var(--color-ink-soft)"
        name={pitcher?.fullName}
        stats={pitcherStats(pitcher)}
        testId="game-pitcher"
      />
    </>
  );
}
