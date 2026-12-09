/**
 * Clubhouse: the manager's office. Rank and record, the pennant chase ladder,
 * and the front office where game points become a better ball club.
 */

import { useState, type CSSProperties } from 'react';
import toast from 'react-hot-toast';
import { Button, ButtonLink } from '../components/common';
import { Header } from '../components/layout/Header';
import { ClubBadge } from '../components/riso';
import { useCareer } from '../hooks/useCareer';
import { useClubs } from '../hooks/useClubs';
import * as api from '../services/api';
import type { CareerSummary, UpgradeKey } from '../types';

const UPGRADE_INK: Record<UpgradeKey, string> = {
  hitting: 'var(--color-pink)',
  pitching: 'var(--color-blue)',
  scouting: 'var(--color-green)',
  bench: 'var(--color-yellow)',
};

function ManagerCard({ summary }: { summary: CareerSummary }) {
  const { career, rank } = summary;
  const span = rank.next ? rank.next - rank.floor : 1;
  const progress = rank.next ? Math.min(1, (career.lifetimePoints - rank.floor) / span) : 1;

  return (
    <section className="relative plate p-5 overflow-hidden" style={{ '--plate': 'var(--color-pink)' } as CSSProperties}>
      <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full halftone text-[var(--color-yellow)]" aria-hidden />
      <p className="relative font-cond font-extrabold uppercase text-sm tracking-[0.16em] text-[var(--color-ink-soft)]">
        Manager · Level {rank.level}
      </p>
      <h2 className="relative mt-1 font-varsity text-4xl leading-none misprint" style={{ textTransform: 'none' }} data-testid="career-title">
        {rank.title}
      </h2>

      <div className="relative mt-4">
        <div className="h-4 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper)]">
          <div className="h-full bg-[var(--color-pink)] animate-count-fill" style={{ width: `${progress * 100}%` }} />
        </div>
        <p className="mt-1 font-cond font-bold uppercase text-sm text-[var(--color-ink-soft)] tabular">
          {rank.next ? `${rank.next - career.lifetimePoints} pts to the next rank` : 'Top of the game'}
        </p>
      </div>

      <dl className="relative mt-4 grid grid-cols-3 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-ink)] gap-[2.5px] text-center font-cond font-extrabold uppercase">
        {[
          { label: 'Record', value: `${career.wins}–${career.losses}` },
          { label: 'Best game', value: career.bestGame },
          { label: 'Pennants', value: career.pennants },
        ].map((stat) => (
          <div key={stat.label} className="bg-[var(--color-paper-light)] py-2">
            <dt className="text-xs tracking-wider text-[var(--color-ink-soft)]">{stat.label}</dt>
            <dd className="text-2xl tabular leading-tight">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Ladder({ summary }: { summary: CareerSummary }) {
  const { clubs } = useClubs();
  // Shown top-down from the World Series, the way a bracket reads
  const stages = summary.ladder.map((stage, index) => ({ ...stage, index })).reverse();

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between">
        <h2 className="text-2xl">The pennant chase</h2>
        <span className="font-cond font-extrabold uppercase text-sm text-[var(--color-ink-soft)]">Season {summary.career.season}</span>
      </div>
      <ol className="mt-3 relative" data-testid="career-ladder">
        <span className="absolute left-[27px] top-4 bottom-4 w-[3px] bg-[var(--color-ink)]" aria-hidden />
        {stages.map((stage) => {
          const club = clubs.find((c) => c.id === stage.clubId);
          const next = stage.status === 'next';
          const won = stage.status === 'won';
          return (
            <li key={stage.name} className="relative flex items-center gap-3 py-1.5" data-status={stage.status}>
              <span
                className={`relative z-10 shrink-0 h-14 w-14 grid place-items-center border-[2.5px] border-[var(--color-ink)] font-varsity text-xl ${
                  won ? 'bg-[var(--color-green)]' : next ? 'bg-[var(--color-yellow)] animate-beacon' : 'bg-[var(--color-paper-dark)] text-[var(--color-ink-faint)]'
                }`}
              >
                {won ? '✓' : stage.index + 1}
              </span>
              <div
                className={`flex-1 min-w-0 flex items-center gap-3 px-3 py-2 border-[2.5px] ${
                  next
                    ? 'border-[var(--color-ink)] bg-[var(--color-paper-light)] shadow-[4px_4px_0_var(--color-pink)]'
                    : won
                      ? 'border-[var(--color-ink)] bg-[var(--color-paper-light)]'
                      : 'border-dashed border-[var(--color-ink-faint)] text-[var(--color-ink-faint)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-varsity text-[17px] leading-tight" style={{ textTransform: 'none' }}>
                    {stage.name}
                  </p>
                  <p className={`text-sm ${next ? '' : 'truncate'}`}>{next ? stage.blurb : won ? `Beat the ${club?.nickname ?? stage.clubId}` : `vs ${club?.nickname ?? stage.clubId}`}</p>
                </div>
                {club && <ClubBadge club={club} size={40} className={stage.status === 'locked' ? 'opacity-40 grayscale' : ''} />}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function FrontOffice({ summary, onChange }: { summary: CareerSummary; onChange: (next: CareerSummary) => void }) {
  const [buying, setBuying] = useState<UpgradeKey | null>(null);
  const [justBought, setJustBought] = useState<UpgradeKey | null>(null);

  async function buy(key: UpgradeKey, name: string) {
    setBuying(key);
    try {
      onChange(await api.buyUpgrade(key));
      setJustBought(key);
      toast.success(`${name} levelled up`);
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not complete the upgrade');
    } finally {
      setBuying(null);
    }
  }

  return (
    <section className="mt-10">
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-2xl">Front office</h2>
        <p className="px-2 py-1 bg-[var(--color-ink)] text-[var(--color-yellow)] font-cond font-extrabold tabular" data-testid="career-points">
          <span key={summary.career.points} className="inline-block animate-bump text-2xl leading-none">
            {summary.career.points}
          </span>
          <span className="ml-1 text-xs uppercase tracking-wider text-[var(--color-paper-dark)]">pts to spend</span>
        </p>
      </div>
      <ul className="mt-3 grid gap-4">
        {summary.upgrades.map((upgrade) => {
          const ink = UPGRADE_INK[upgrade.key];
          const maxed = upgrade.cost === null;
          const short = !maxed && summary.career.points < upgrade.cost!;
          return (
            <li key={upgrade.key} className="plate p-4" style={{ '--plate': ink } as CSSProperties} data-testid={`upgrade-${upgrade.key}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-cond font-extrabold uppercase text-xs tracking-[0.16em] text-[var(--color-ink-soft)]">{upgrade.role}</p>
                  <h3 className="font-varsity text-xl leading-tight" style={{ textTransform: 'none' }}>
                    {upgrade.name}
                  </h3>
                </div>
                <div key={justBought === upgrade.key ? upgrade.level : 'still'} className={`flex gap-1 pt-1 ${justBought === upgrade.key ? 'animate-bump' : ''}`} aria-label={`Level ${upgrade.level} of ${upgrade.maxLevel}`}>
                  {Array.from({ length: upgrade.maxLevel }, (_, i) => (
                    <span
                      key={i}
                      className="h-5 w-3.5 border-2 border-[var(--color-ink)]"
                      style={{ background: i < upgrade.level ? ink : 'transparent' }}
                    />
                  ))}
                </div>
              </div>
              <p className="mt-1 text-[var(--color-ink-soft)]">{upgrade.blurb}</p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="font-cond font-extrabold uppercase text-sm">
                  Each level: <span className="px-1 border-2 border-[var(--color-ink)]" style={{ background: ink }}>{upgrade.perLevel}</span>
                </span>
                {maxed ? (
                  <span className="font-varsity text-lg" style={{ textTransform: 'none' }}>
                    Maxed
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant={short ? 'secondary' : 'roll'}
                    disabled={short || buying !== null}
                    isLoading={buying === upgrade.key}
                    onClick={() => buy(upgrade.key, upgrade.name)}
                    data-testid={`buy-${upgrade.key}`}
                  >
                    {short ? `Need ${upgrade.cost! - summary.career.points} more` : `Level up · ${upgrade.cost}`}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
        <li className="p-4 border-[2.5px] border-dashed border-[var(--color-ink-faint)] text-[var(--color-ink-faint)]">
          <p className="font-cond font-extrabold uppercase text-xs tracking-[0.16em]">Equipment room</p>
          <h3 className="font-varsity text-xl leading-tight" style={{ textTransform: 'none' }}>
            Dugout tricks
          </h3>
          <p className="mt-1">Pinch hitters, lucky bats and rally caps. The crate hasn&rsquo;t arrived yet.</p>
        </li>
      </ul>
    </section>
  );
}

export function Clubhouse() {
  const { summary, setSummary, error } = useCareer();

  return (
    <div className="min-h-screen flex flex-col">
      <Header title="Clubhouse" showBack backTo="/" />
      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6" data-testid="clubhouse">
        {error ? (
          <p className="font-bold text-[var(--color-red)]">{error}</p>
        ) : !summary ? (
          <div className="grid gap-4">
            <div className="plate h-48 animate-pulse" />
            <div className="plate h-64 animate-pulse" />
          </div>
        ) : (
          <>
            <ManagerCard summary={summary} />
            <FrontOffice summary={summary} onChange={setSummary} />
            <Ladder summary={summary} />
            <ButtonLink to="/" variant="roll" size="lg" className="w-full mt-10">
              Back to the dugout
            </ButtonLink>
          </>
        )}
      </main>
    </div>
  );
}
