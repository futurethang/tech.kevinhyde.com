/**
 * Start from a real club: pick one, see the lineup it would field, then
 * play the computer straight away or keep the team.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Button } from '../components/common';
import { Header } from '../components/layout/Header';
import { ClubBadge } from '../components/riso';
import { ClubGrid } from '../components/riso/ClubGrid';
import { Sheet } from '../components/riso/Sheet';
import { useTeamStore } from '../stores/teamStore';
import * as api from '../services/api';
import type { Club, LineupEntry } from '../types';

export function Start() {
  const navigate = useNavigate();
  const addTeam = useTeamStore((s) => s.addTeam);
  const [club, setClub] = useState<Club | null>(null);
  const [lineup, setLineup] = useState<LineupEntry[] | null>(null);
  const [lineupError, setLineupError] = useState('');
  const [busy, setBusy] = useState<'cpu' | 'save' | null>(null);

  async function pick(next: Club) {
    setClub(next);
    setLineup(null);
    setLineupError('');
    try {
      const { lineup } = await api.getClubLineup(next.id);
      setLineup(lineup);
    } catch (err) {
      setLineupError((err as { message?: string })?.message || 'Could not load that lineup');
    }
  }

  async function draft(then: 'cpu' | 'save') {
    if (!club) return;
    setBusy(then);
    try {
      const team = await api.createTeamFromClub(club.id);
      addTeam(team);
      if (then === 'cpu') {
        const game = await api.createCpuGame(team.id);
        navigate(`/game/${game.id}`);
      } else {
        toast.success(`${team.name} added to your teams`);
        navigate(`/teams/${team.id}`);
      }
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Something went wrong');
      setBusy(null);
    }
  }

  const hitters = lineup?.filter((e) => e.position !== 'SP') ?? [];
  const starter = lineup?.find((e) => e.position === 'SP');

  return (
    <div className="min-h-screen flex flex-col">
      <Header title="Pick your club" showBack backTo="/" />
      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6">
        <p className="mb-6 text-lg text-[var(--color-ink-soft)]">
          Every club comes with its real roster: the best bat at each spot, its ace on the mound.
        </p>
        <ClubGrid onPick={pick} selectedId={club?.id} />
      </main>

      <Sheet
        open={club !== null}
        onClose={() => !busy && setClub(null)}
        labelledBy="lineup-title"
        title={
          club && (
            <div className="flex items-center gap-3">
              <ClubBadge club={club} size={48} />
              <div>
                <p className="font-cond font-bold uppercase text-sm tracking-wide text-[var(--color-ink-soft)]">
                  {club.league} {club.division}
                </p>
                <h2 id="lineup-title" className="font-varsity text-2xl leading-none" style={{ textTransform: 'none' }}>
                  {club.nickname}
                </h2>
              </div>
            </div>
          )
        }
        footer={
          <div className="grid gap-3">
            <Button
              variant="roll"
              size="lg"
              onClick={() => draft('cpu')}
              isLoading={busy === 'cpu'}
              disabled={!lineup || busy !== null}
              data-testid="start-play-cpu"
            >
              Play ball vs CPU
            </Button>
            <Button
              variant="secondary"
              onClick={() => draft('save')}
              isLoading={busy === 'save'}
              disabled={!lineup || busy !== null}
              data-testid="start-save-team"
            >
              Save team &amp; edit lineup
            </Button>
          </div>
        }
      >
        {lineupError ? (
          <p className="text-[var(--color-red)] font-bold">{lineupError}</p>
        ) : !lineup ? (
          <div className="grid gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-11 bg-[var(--color-paper-dark)] animate-pulse" />
            ))}
          </div>
        ) : (
          <div data-testid="club-lineup">
            <ol className="divide-y-2 divide-dashed divide-[var(--color-ink)]/25">
              {hitters.map((entry) => (
                <li key={entry.mlbPlayerId} className="flex items-center gap-3 py-2">
                  <span className="w-7 font-varsity text-xl text-[var(--color-pink-deep)] tabular">{entry.battingOrder}</span>
                  <span className="w-9 font-cond font-extrabold text-sm border-2 border-[var(--color-ink)] text-center py-0.5">
                    {entry.position}
                  </span>
                  <span className="flex-1 font-semibold truncate">{entry.name}</span>
                  <span className="font-cond font-bold tabular text-[var(--color-ink-soft)]">{entry.line}</span>
                </li>
              ))}
            </ol>
            {starter && (
              <div className="mt-4 flex items-center gap-3 p-3 bg-[var(--color-yellow)] border-[2.5px] border-[var(--color-ink)]">
                <span className="font-cond font-extrabold text-sm border-2 border-[var(--color-ink)] px-1.5 py-0.5 bg-[var(--color-paper-light)]">
                  SP
                </span>
                <span className="flex-1 font-semibold truncate">{starter.name}</span>
                <span className="font-cond font-bold tabular">{starter.line}</span>
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
