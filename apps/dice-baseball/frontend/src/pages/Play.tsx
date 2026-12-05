/**
 * Play: choose your team, then the computer (any club, or a surprise) or a
 * friend (share a code, or type theirs).
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Button, ButtonLink } from '../components/common';
import { Header } from '../components/layout/Header';
import { ClubGrid } from '../components/riso/ClubGrid';
import { useTeams } from '../hooks/useTeams';
import * as api from '../services/api';
import type { Club, Game } from '../types';

const WAIT_FOR_FRIEND_MS = 5 * 60 * 1000;

export function Play() {
  const navigate = useNavigate();
  const { readyTeams, loading } = useTeams();
  const [teamId, setTeamId] = useState('');
  const [busy, setBusy] = useState<'cpu' | 'create' | 'join' | null>(null);
  const [showClubs, setShowClubs] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [hosted, setHosted] = useState<Game | null>(null);
  const [error, setError] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedId = teamId || readyTeams[0]?.id || '';

  function stopWaiting() {
    if (pollRef.current) clearInterval(pollRef.current);
    if (stopRef.current) clearTimeout(stopRef.current);
    pollRef.current = null;
    stopRef.current = null;
  }

  useEffect(() => stopWaiting, []);

  function fail(err: unknown, fallback: string) {
    setError((err as { message?: string })?.message || fallback);
    setBusy(null);
  }

  async function playComputer(club?: Club) {
    if (!selectedId) return;
    setBusy('cpu');
    setError('');
    try {
      const game = await api.createCpuGame(selectedId, club?.id);
      navigate(`/game/${game.id}`);
    } catch (err) {
      fail(err, 'Could not start the game');
    }
  }

  async function hostGame() {
    if (!selectedId) return;
    setBusy('create');
    setError('');
    try {
      const game = await api.createGame(selectedId);
      setHosted(game);
      setBusy(null);
      pollRef.current = setInterval(async () => {
        try {
          const latest = await api.getGameById(game.id);
          if (latest.status === 'active') {
            stopWaiting();
            navigate(`/game/${game.id}`);
          }
        } catch {
          // Keep waiting; the next poll may succeed
        }
      }, 2000);
      stopRef.current = setTimeout(stopWaiting, WAIT_FOR_FRIEND_MS);
    } catch (err) {
      fail(err, 'Could not create the game');
    }
  }

  async function joinFriend() {
    const code = joinCode.trim().toUpperCase();
    if (!code || !selectedId) return;
    setBusy('join');
    setError('');
    try {
      const game = await api.joinGame(code, selectedId);
      navigate(`/game/${game.id}`);
    } catch (err) {
      fail(err, 'Could not join that game');
    }
  }

  if (hosted) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header title="Waiting for a friend" />
        <main className="flex-1 max-w-xl w-full mx-auto px-4 py-10 text-center">
          <p className="font-cond font-extrabold uppercase text-lg">Send them this code</p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(hosted.joinCode);
              toast.success('Code copied');
            }}
            className="mt-4 inline-block plate press px-6 py-4"
            style={{ '--plate': 'var(--color-pink)' } as CSSProperties}
            aria-label={`Join code ${hosted.joinCode}. Tap to copy`}
          >
            <span className="font-varsity text-5xl tracking-[0.12em]" data-testid="play-created-join-code">
              {hosted.joinCode}
            </span>
            <span className="block mt-1 font-cond font-bold uppercase text-sm text-[var(--color-ink-soft)]">Tap to copy</span>
          </button>
          <div className="mt-10 flex items-center justify-center gap-3 font-cond font-extrabold uppercase">
            <span className="inline-block h-4 w-4 rounded-full bg-[var(--color-pink)] animate-ping" />
            They join, you play. Visitors bat first.
          </div>
          <Button
            variant="ghost"
            className="mt-10"
            onClick={() => {
              stopWaiting();
              setHosted(null);
            }}
          >
            Cancel
          </Button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header title="Play ball" showBack backTo="/" />
      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6">
        {loading ? (
          <div className="plate h-32 animate-pulse" />
        ) : readyTeams.length === 0 ? (
          <section className="plate p-5" style={{ '--plate': 'var(--color-yellow)' } as CSSProperties}>
            <h2 className="font-varsity text-3xl" style={{ textTransform: 'none' }}>
              You need a team
            </h2>
            <p className="mt-2 text-[var(--color-ink-soft)]">Grab a real club&rsquo;s lineup in one tap.</p>
            <ButtonLink to="/start" variant="roll" size="lg" className="w-full mt-5">
              Pick a club
            </ButtonLink>
          </section>
        ) : (
          <>
            {/* Your team */}
            <section>
              <h2 className="text-sm tracking-[0.18em] text-[var(--color-ink-soft)] mb-2">Your team</h2>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Your team">
                {readyTeams.map((team) => {
                  const on = team.id === selectedId;
                  return (
                    <button
                      key={team.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setTeamId(team.id)}
                      className={`px-4 h-11 font-cond font-extrabold uppercase text-lg border-[2.5px] border-[var(--color-ink)] ${
                        on ? 'bg-[var(--color-ink)] text-[var(--color-paper-light)] shadow-[3px_3px_0_var(--color-pink)]' : 'bg-[var(--color-paper-light)]'
                      }`}
                    >
                      {team.name}
                    </button>
                  );
                })}
              </div>
            </section>

            {error && (
              <p className="mt-6 p-3 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-red)] font-bold" role="alert">
                {error}
              </p>
            )}

            {/* Versus the computer */}
            <section className="mt-8 plate p-5" style={{ '--plate': 'var(--color-blue)' } as CSSProperties}>
              <h2 className="font-varsity text-3xl" style={{ textTransform: 'none' }}>
                vs. Computer
              </h2>
              <p className="mt-1 text-[var(--color-ink-soft)]">It plays a real club. Its at-bats roll themselves.</p>
              <Button
                variant="roll"
                size="lg"
                className="w-full mt-5"
                onClick={() => playComputer()}
                isLoading={busy === 'cpu' && !showClubs}
                disabled={busy !== null}
                data-testid="play-cpu-random"
              >
                Surprise me
              </Button>
              <button
                type="button"
                onClick={() => setShowClubs((v) => !v)}
                aria-expanded={showClubs}
                className="mt-4 w-full font-cond font-extrabold uppercase underline decoration-2 underline-offset-4 decoration-[var(--color-blue)]"
              >
                {showClubs ? 'Hide clubs' : 'Or pick the opponent'}
              </button>
              {showClubs && (
                <div className="mt-5">
                  <ClubGrid compact onPick={(club) => playComputer(club)} />
                </div>
              )}
            </section>

            {/* Versus a friend */}
            <section className="mt-8 plate p-5" style={{ '--plate': 'var(--color-pink)' } as CSSProperties}>
              <h2 className="font-varsity text-3xl" style={{ textTransform: 'none' }}>
                vs. a Friend
              </h2>
              <p className="mt-1 text-[var(--color-ink-soft)]">Host and share a code, or type theirs.</p>
              <Button
                variant="primary"
                className="w-full mt-5"
                onClick={hostGame}
                isLoading={busy === 'create'}
                disabled={busy !== null}
                data-testid="play-create-game"
              >
                Host a game
              </Button>
              <form
                className="mt-5 flex gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void joinFriend();
                }}
              >
                <input
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  maxLength={6}
                  placeholder="CODE"
                  aria-label="Friend's join code"
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="min-w-0 flex-1 px-3 h-12 font-varsity text-2xl tracking-[0.15em] text-center bg-[var(--color-paper-light)] border-[2.5px] border-[var(--color-ink)] focus:outline-none focus:shadow-[4px_4px_0_var(--color-blue)] placeholder:text-[var(--color-ink-faint)]"
                  data-testid="play-join-code-input"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  isLoading={busy === 'join'}
                  disabled={joinCode.length !== 6 || busy !== null}
                  data-testid="play-join-game"
                >
                  Join
                </Button>
              </form>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
