/**
 * PlayerDetailModal: a player's season as a printed stat card, with an
 * optional side-by-side comparison against another player at the position.
 */

import { useEffect, useRef, useState } from 'react';
import type { MLBPlayer } from '../../types';
import { Sheet } from '../riso/Sheet';
import { Button } from './Button';
import * as api from '../../services/api';

interface PlayerDetailModalProps {
  player: MLBPlayer | null;
  isOpen: boolean;
  onClose: () => void;
}

const PITCHER_POSITIONS = ['SP', 'RP', 'P'];

function rate(value: number | undefined, digits: number): string {
  return (value ?? 0).toFixed(digits).replace(/^0(?=\.)/, '');
}

export function PlayerDetailModal({ player, isOpen, onClose }: PlayerDetailModalProps) {
  const [comparing, setComparing] = useState(false);
  const [other, setOther] = useState<MLBPlayer | null>(null);
  const [results, setResults] = useState<MLBPlayer[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setComparing(false);
      setOther(null);
      setResults([]);
    }
  }, [isOpen]);

  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
  }, []);

  if (!isOpen || !player) return null;
  const subject = player;

  function search(text: string) {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (text.trim().length < 2) {
      setResults([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const { players } = await api.getPlayers({ search: text.trim(), position: subject.primaryPosition, limit: 10 });
        setResults(players.filter((p) => p.mlbId !== subject.mlbId));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);
  }

  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      labelledBy="player-title"
      title={
        <div className="flex items-center gap-3 min-w-0">
          {subject.photoUrl && (
            <img
              src={subject.photoUrl}
              alt=""
              className="w-14 h-14 object-cover border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper-dark)] shrink-0"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
          )}
          <div className="min-w-0">
            <p className="font-cond font-bold uppercase text-sm tracking-wide text-[var(--color-ink-soft)] truncate">
              {subject.primaryPosition} · {subject.currentTeam ?? 'Free agent'}
            </p>
            <h2 id="player-title" className="font-varsity text-2xl leading-none truncate" style={{ textTransform: 'none' }}>
              {subject.fullName}
            </h2>
          </div>
        </div>
      }
      footer={
        !comparing && (
          <Button variant="secondary" className="w-full" onClick={() => setComparing(true)}>
            Compare with another {subject.primaryPosition}
          </Button>
        )
      }
    >
      {comparing && !other && (
        <div className="mb-6">
          <input
            autoFocus
            type="search"
            placeholder={`Search ${subject.primaryPosition}s by name`}
            aria-label="Search players to compare"
            onChange={(event) => search(event.target.value)}
            className="w-full px-4 py-3 bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] focus:outline-none focus:shadow-[4px_4px_0_var(--color-blue)]"
          />
          {searching && <p className="mt-2 font-cond font-bold uppercase text-sm">Searching…</p>}
          {results.length > 0 && (
            <ul className="mt-2 border-[2.5px] border-[var(--color-ink)] divide-y-2 divide-[var(--color-ink)]">
              {results.map((p) => (
                <li key={p.mlbId}>
                  <button
                    type="button"
                    onClick={() => setOther(p)}
                    className="w-full text-left px-3 py-2 bg-[var(--color-paper-light)] hover:bg-[var(--color-yellow)]"
                  >
                    <span className="block font-semibold">{p.fullName}</span>
                    <span className="block text-sm text-[var(--color-ink-soft)]">{p.currentTeam}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className={`grid gap-6 ${other ? 'grid-cols-2' : ''}`}>
        <PlayerStats player={subject} heading={other ? subject.fullName : undefined} />
        {other && (
          <div>
            <PlayerStats player={other} heading={other.fullName} />
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => setOther(null)}>
              Remove
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function PlayerStats({ player, heading }: { player: MLBPlayer; heading?: string }) {
  const pitcher = PITCHER_POSITIONS.includes(player.primaryPosition);
  const compact = Boolean(heading);

  let headline: [string, string][];
  let detail: [string, string][];

  if (pitcher) {
    const s = player.pitchingStats;
    if (!s) return <p className="text-[var(--color-ink-soft)]">No pitching stats this season.</p>;
    const ip = s.inningsPitched || 0;
    const per9 = (n: number) => (ip > 0 ? ((n * 9) / ip).toFixed(1) : '0.0');
    headline = [
      ['ERA', s.era.toFixed(2)],
      ['WHIP', s.whip.toFixed(2)],
      ['W-L', `${s.wins}-${s.losses}`],
    ];
    detail = [
      ['K/9', s.kPer9 ? s.kPer9.toFixed(1) : per9(s.strikeouts)],
      ['BB/9', s.bbPer9 ? s.bbPer9.toFixed(1) : per9(s.walks)],
      ['IP', ip.toFixed(1)],
      ['Starts', String(s.gamesStarted)],
      ['K', String(s.strikeouts)],
      ['HR', String(s.homeRuns)],
    ];
  } else {
    const s = player.battingStats;
    if (!s) return <p className="text-[var(--color-ink-soft)]">No batting stats this season.</p>;
    headline = [
      ['AVG', rate(s.avg, 3)],
      ['OPS', rate(s.ops, 3)],
      ['HR', String(s.homeRuns)],
    ];
    detail = [
      ['OBP', rate(s.obp, 3)],
      ['SLG', rate(s.slg, 3)],
      ['RBI', String(s.rbi)],
      ['H', String(s.hits)],
      ['BB', String(s.walks)],
      ['SB', String(s.stolenBases)],
    ];
  }

  return (
    <div>
      {heading && <h3 className="font-cond font-extrabold uppercase text-lg mb-2 truncate">{heading}</h3>}
      <div className={`grid ${compact ? 'grid-cols-1' : 'grid-cols-3'} gap-2`}>
        {headline.map(([label, value], i) => (
          <div
            key={label}
            className="border-[2.5px] border-[var(--color-ink)] p-2 text-center"
            style={{ background: ['var(--color-yellow)', 'var(--color-pink)', 'var(--color-paper-light)'][i] }}
          >
            <div className={`font-varsity tabular ${compact ? 'text-xl' : 'text-[24px]'} leading-tight`}>{value}</div>
            <div className="font-cond font-extrabold uppercase text-xs tracking-wide">{label}</div>
          </div>
        ))}
      </div>
      <dl className={`mt-3 grid ${compact ? 'grid-cols-2' : 'grid-cols-3'} gap-x-4 gap-y-2`}>
        {detail.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between border-b-2 border-dashed border-[var(--color-ink)]/30 pb-1">
            <dt className="font-cond font-bold uppercase text-sm text-[var(--color-ink-soft)]">{label}</dt>
            <dd className="font-cond font-extrabold text-lg tabular">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
