/**
 * All 30 clubs as printed patches, grouped by league and division.
 */

import type { Club } from '../../types';
import { useClubs } from '../../hooks/useClubs';
import { ClubBadge } from './ClubBadge';

interface ClubGridProps {
  onPick: (club: Club) => void;
  selectedId?: string | null;
  compact?: boolean;
}

export function ClubGrid({ onPick, selectedId, compact = false }: ClubGridProps) {
  const { clubs, error } = useClubs();

  if (error) return <p className="text-[var(--color-red)] font-bold">{error}</p>;
  if (clubs.length === 0) {
    return (
      <div className={`grid ${compact ? 'grid-cols-5' : 'grid-cols-3'} gap-3`}>
        {Array.from({ length: compact ? 10 : 9 }, (_, i) => (
          <div key={i} className="aspect-square plate animate-pulse" />
        ))}
      </div>
    );
  }

  const groups = (['AL', 'NL'] as const).flatMap((league) =>
    (['East', 'Central', 'West'] as const).map((division) => ({
      label: `${league} ${division}`,
      clubs: clubs.filter((c) => c.league === league && c.division === division),
    }))
  );

  return (
    <div className="grid gap-6">
      {groups.map((group) => (
        <section key={group.label}>
          <h3 className="text-sm tracking-[0.18em] text-[var(--color-ink-soft)] mb-2 flex items-center gap-2">
            <span className="h-[3px] w-5 bg-[var(--color-ink)]" />
            {group.label}
          </h3>
          <div className={`grid ${compact ? 'grid-cols-5 gap-2' : 'grid-cols-3 sm:grid-cols-5 gap-3'}`}>
            {group.clubs.map((club) => {
              const selected = club.id === selectedId;
              return (
                <button
                  key={club.id}
                  type="button"
                  onClick={() => onPick(club)}
                  data-testid={`club-${club.id}`}
                  aria-pressed={selected}
                  className={`press flex flex-col items-center gap-1.5 border-[2.5px] border-[var(--color-ink)] ${
                    compact ? 'p-1.5' : 'p-2.5'
                  } ${selected ? 'bg-[var(--color-yellow)]' : 'bg-[var(--color-paper-light)]'}`}
                  style={{
                    boxShadow: `3px 3px 0 ${selected ? 'var(--color-pink)' : 'var(--color-ink)'}`,
                    ['--plate' as string]: selected ? 'var(--color-pink)' : 'var(--color-ink)',
                  }}
                >
                  <ClubBadge club={club} size={compact ? 38 : 52} />
                  <span
                    className={`font-cond font-extrabold uppercase leading-none text-center ${
                      compact ? 'text-[11px]' : 'text-sm'
                    }`}
                  >
                    {club.nickname}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
