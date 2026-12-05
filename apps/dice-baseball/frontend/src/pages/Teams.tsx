/**
 * Teams: your clubhouse. Each team is a printed card; open one to edit its
 * lineup on the field.
 */

import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Button, ButtonLink, ConfirmDialog } from '../components/common';
import { Header } from '../components/layout/Header';
import { Sheet } from '../components/riso/Sheet';
import { TeamEditor } from '../components/team';
import { useTeams } from '../hooks/useTeams';
import { useTeamStore } from '../stores/teamStore';
import * as api from '../services/api';
import type { Team } from '../types';

const PLATES = ['var(--color-pink)', 'var(--color-blue)', 'var(--color-yellow)', 'var(--color-green)'];

export function Teams() {
  const { teamId } = useParams<{ teamId: string }>();
  if (teamId) return <TeamEditor teamId={teamId} />;
  return <TeamList />;
}

function TeamList() {
  const navigate = useNavigate();
  const { teams, loading } = useTeams();
  const setTeams = useTeamStore((s) => s.setTeams);
  const removeTeam = useTeamStore((s) => s.deleteTeam);

  const [naming, setNaming] = useState<{ mode: 'new' | 'copy'; source?: Team } | null>(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Team | null>(null);

  function openNaming(mode: 'new' | 'copy', source?: Team) {
    setNaming({ mode, source });
    setName(mode === 'copy' && source ? `${source.name} II`.slice(0, 50) : '');
  }

  async function submitName() {
    const trimmed = name.trim();
    if (!trimmed || !naming) return;
    setSaving(true);
    try {
      const team =
        naming.mode === 'copy' && naming.source
          ? await api.duplicateTeam(naming.source.id, trimmed)
          : await api.createTeam(trimmed);
      setTeams([...teams, team]);
      setNaming(null);
      navigate(`/teams/${team.id}`);
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not save the team');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    const team = deleting;
    setDeleting(null);
    try {
      await api.deleteTeam(team.id);
      removeTeam(team.id);
      toast.success(`${team.name} deleted`);
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not delete the team');
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header title="My teams" showBack backTo="/" />
      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6">
        <div className="grid grid-cols-2 gap-3">
          <ButtonLink to="/start" variant="roll" data-testid="teams-new-from-club">
            From a club
          </ButtonLink>
          <Button variant="secondary" onClick={() => openNaming('new')} data-testid="teams-new-blank">
            Start blank
          </Button>
        </div>

        {loading ? (
          <div className="mt-8 grid gap-4">
            {[0, 1].map((i) => (
              <div key={i} className="plate h-28 animate-pulse" />
            ))}
          </div>
        ) : teams.length === 0 ? (
          <p className="mt-10 text-center text-lg text-[var(--color-ink-soft)]">
            No teams yet. Pick a club to get a full lineup instantly.
          </p>
        ) : (
          <ul className="mt-8 grid gap-5">
            {teams.map((team, index) => {
              const filled = team.roster?.length ?? 0;
              return (
                <li
                  key={team.id}
                  className="plate"
                  style={{ '--plate': PLATES[index % PLATES.length] } as CSSProperties}
                  data-testid="team-card"
                >
                  <Link to={`/teams/${team.id}`} className="block p-4 hover:bg-[var(--color-paper)]">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-varsity text-2xl leading-tight" style={{ textTransform: 'none' }}>
                        {team.name}
                      </h2>
                      <span
                        className={`shrink-0 px-2 py-1 font-cond font-extrabold uppercase text-xs border-2 border-[var(--color-ink)] ${
                          team.rosterComplete ? 'bg-[var(--color-green)]' : 'bg-[var(--color-yellow)]'
                        }`}
                      >
                        {team.rosterComplete ? 'Ready' : `${filled}/10`}
                      </span>
                    </div>
                    {/* Ten pips, one per position */}
                    <div className="mt-3 flex gap-1" aria-label={`${filled} of 10 positions filled`}>
                      {Array.from({ length: 10 }, (_, i) => (
                        <span
                          key={i}
                          className={`h-2.5 flex-1 border-2 border-[var(--color-ink)] ${
                            i < filled ? 'bg-[var(--color-ink)]' : 'bg-transparent'
                          }`}
                        />
                      ))}
                    </div>
                  </Link>
                  <div className="flex border-t-[2.5px] border-[var(--color-ink)] font-cond font-extrabold uppercase text-sm">
                    <Link to={`/teams/${team.id}`} className="flex-1 h-11 grid place-items-center hover:bg-[var(--color-yellow)]">
                      Edit lineup
                    </Link>
                    <button
                      type="button"
                      onClick={() => openNaming('copy', team)}
                      className="flex-1 h-11 uppercase border-l-[2.5px] border-[var(--color-ink)] hover:bg-[var(--color-yellow)]"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(team)}
                      className="flex-1 h-11 uppercase border-l-[2.5px] border-[var(--color-ink)] hover:bg-[var(--color-red)]"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <Sheet
        open={naming !== null}
        onClose={() => !saving && setNaming(null)}
        labelledBy="name-title"
        title={
          <h2 id="name-title" className="font-varsity text-2xl" style={{ textTransform: 'none' }}>
            {naming?.mode === 'copy' ? `Copy ${naming.source?.name}` : 'Name your team'}
          </h2>
        }
        footer={
          <Button variant="roll" size="lg" className="w-full" onClick={submitName} isLoading={saving} disabled={!name.trim()}>
            {naming?.mode === 'copy' ? 'Make the copy' : 'Create team'}
          </Button>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submitName();
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={50}
            placeholder="e.g. Sunday Sluggers"
            aria-label="Team name"
            className="w-full px-4 py-3 font-cond font-extrabold text-2xl uppercase bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] focus:outline-none focus:shadow-[4px_4px_0_var(--color-blue)]"
          />
        </form>
      </Sheet>

      <ConfirmDialog
        isOpen={deleting !== null}
        title={`Delete ${deleting?.name}?`}
        message="Its lineup goes with it. This can't be undone."
        confirmText="Delete"
        confirmVariant="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
