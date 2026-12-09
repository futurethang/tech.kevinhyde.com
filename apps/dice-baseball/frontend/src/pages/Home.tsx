/**
 * Home: the fastest way into a game. One tap plays the computer with your
 * team; new players pick a real club first.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Button, ButtonLink } from '../components/common';
import { ClubBadge, Die } from '../components/riso';
import { useCareer } from '../hooks/useCareer';
import { useClubs } from '../hooks/useClubs';
import { useAuthStore } from '../stores/authStore';
import { useTeams } from '../hooks/useTeams';
import * as api from '../services/api';
import { CPU_USER_ID, type Game, type Team } from '../types';

function scoreLine(game: Game, myId: string): string {
  if (game.status === 'waiting') return `Waiting for a friend · code ${game.joinCode}`;
  const state = game.state;
  if (!state) return 'In progress';
  const half = state.isTopOfInning ? 'Top' : 'Bot';
  const iAmHome = game.homeUserId === myId;
  const [visitorRuns, homeRuns] = state.scores;
  const mine = iAmHome ? homeRuns : visitorRuns;
  const theirs = iAmHome ? visitorRuns : homeRuns;
  return `${half} ${state.inning} · ${mine}–${theirs}`;
}

function opponentName(game: Game, myId: string): string {
  const theirs = game.homeUserId === myId ? game.visitorTeam : game.homeTeam;
  if (game.visitorUserId === CPU_USER_ID) return `CPU ${game.visitorTeam?.name ?? ''}`.trim();
  return theirs?.name ?? 'Open seat';
}

export function Home() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const { readyTeams, loading } = useTeams();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [starting, setStarting] = useState(false);
  const { summary } = useCareer();
  const { clubs } = useClubs();
  const stage = summary?.ladder.find((s) => s.status === 'next');
  const stageClub = clubs.find((c) => c.id === stage?.clubId);
  const rookie = summary?.career.gamesPlayed === 0;

  const team: Team | undefined = readyTeams.find((t) => t.id === teamId) ?? readyTeams[0];

  useEffect(() => {
    api
      .getActiveGames()
      .then(({ games }) => setGames(games))
      .catch(() => setGames([]));
  }, []);

  async function playComputer() {
    if (!team) return;
    setStarting(true);
    try {
      const game = await api.createCareerGame(team.id);
      navigate(`/game/${game.id}`);
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not start the game');
      setStarting(false);
    }
  }

  function cycleTeam() {
    if (readyTeams.length < 2 || !team) return;
    const index = readyTeams.findIndex((t) => t.id === team.id);
    setTeamId(readyTeams[(index + 1) % readyTeams.length].id);
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="max-w-xl w-full mx-auto flex items-center justify-between px-4 pt-4">
        <span className="font-cond font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
          {user?.displayName}
          {user && (
            <span className="ml-2 tabular text-[var(--color-ink)]">
              {user.wins}–{user.losses}
            </span>
          )}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            logout();
            navigate('/auth');
          }}
        >
          Log out
        </Button>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 pb-10">
        {/* Poster masthead */}
        <section className="relative pt-6 pb-8 overflow-hidden">
          <div className="absolute -right-6 top-2 w-44 h-44 rounded-full halftone text-[var(--color-pink)] opacity-70" />
          <div className="absolute right-20 top-24 w-28 h-28 rounded-full halftone-fine text-[var(--color-blue)] opacity-60" />
          <div className="relative flex gap-3 mb-2" aria-hidden>
            <div className="rotate-[-12deg]">
              <Die value={6} size={52} />
            </div>
            <div className="rotate-[9deg] mt-3">
              <Die value={3} size={52} fill="var(--color-paper-light)" plate="var(--color-blue)" />
            </div>
          </div>
          <h1
            className="relative font-varsity text-[64px] leading-[0.88] misprint"
            style={{ textTransform: 'none', letterSpacing: '-0.01em' }}
          >
            Dice
            <br />
            Baseball
          </h1>
          <p className="relative mt-4 font-cond font-bold text-xl uppercase tracking-wide">
            Real lineups. Two dice. You make the calls.
          </p>
        </section>

        {/* The one big action */}
        {loading ? (
          <div className="plate h-40 animate-pulse" />
        ) : team ? (
          <section className="plate p-5" style={{ '--plate': 'var(--color-blue)' } as React.CSSProperties}>
            <p className="font-cond font-bold uppercase tracking-wide text-sm text-[var(--color-ink-soft)]">
              Your team
            </p>
            <button
              type="button"
              onClick={cycleTeam}
              className="font-varsity text-3xl text-left leading-tight"
              style={{ textTransform: 'none' }}
              aria-label={readyTeams.length > 1 ? `Team: ${team.name}. Tap to switch team` : `Team: ${team.name}`}
            >
              {team.name}
              {readyTeams.length > 1 && (
                <span className="ml-2 align-middle font-cond text-base text-[var(--color-blue)] underline decoration-2 underline-offset-4">
                  switch
                </span>
              )}
            </button>
            {stage && (
              <div className="mt-4 flex items-center gap-3 p-3 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper)]" data-testid="home-next-game">
                {stageClub && <ClubBadge club={stageClub} size={52} />}
                <div className="min-w-0 flex-1">
                  <p className="font-cond font-extrabold uppercase text-xs tracking-[0.16em] text-[var(--color-pink-deep)]">
                    Next up · Game {summary!.ladder.indexOf(stage) + 1} of 9
                  </p>
                  <p className="font-varsity text-xl leading-tight truncate" style={{ textTransform: 'none' }}>
                    {stage.name}
                  </p>
                  <p className="text-sm text-[var(--color-ink-soft)] truncate">
                    vs {stageClub?.nickname ?? stage.clubId} · {stage.blurb}
                  </p>
                </div>
              </div>
            )}
            <div className="mt-5 grid gap-4">
              <Button variant="roll" size="lg" onClick={playComputer} isLoading={starting} data-testid="home-play-cpu">
                Play ball
              </Button>
              <ButtonLink to="/play" variant="secondary" data-testid="nav-play-link">
                Play a friend
              </ButtonLink>
            </div>
          </section>
        ) : (
          <section className="plate p-5" style={{ '--plate': 'var(--color-yellow)' } as React.CSSProperties}>
            <h2 className="font-varsity text-3xl normal-case" style={{ textTransform: 'none' }}>
              Pick your club
            </h2>
            <p className="mt-2 text-[var(--color-ink-soft)]">
              Start with any MLB team&rsquo;s real lineup. You can swap players any time.
            </p>
            <ButtonLink to="/start" variant="roll" size="lg" className="w-full mt-5" data-testid="home-pick-club">
              Choose a team
            </ButtonLink>
            <Link to="/play" data-testid="nav-play-link" className="sr-only">
              Play
            </Link>
          </section>
        )}

        {/* The manager's desk */}
        {summary && team && (
          <Link
            to="/clubhouse"
            className="mt-8 plate press flex items-center gap-4 p-4"
            style={{ '--plate': 'var(--color-yellow)' } as React.CSSProperties}
            data-testid="home-clubhouse"
          >
            <span className="shrink-0 grid place-items-center h-14 w-14 bg-[var(--color-ink)] text-[var(--color-yellow)] font-varsity text-2xl">
              {summary.rank.level}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-varsity text-xl leading-tight truncate" style={{ textTransform: 'none' }}>
                {summary.rank.title}
              </span>
              <span className="block text-sm text-[var(--color-ink-soft)]">
                {summary.career.points > 0
                  ? `${summary.career.points} pts to spend in the front office`
                  : 'Clubhouse: your rank, the pennant chase, upgrades'}
              </span>
            </span>
            <span className="font-cond font-extrabold uppercase text-[var(--color-blue)]">Open →</span>
          </Link>
        )}

        {/* First day on the job */}
        {rookie && team && (
          <ol className="mt-8 grid gap-2 font-cond font-bold uppercase" data-testid="home-rookie-guide">
            {[
              ['Play ball', 'The dice and your players’ real stats decide each at-bat.'],
              ['Make the calls', 'In big spots the game stops for you. Nail the call to tilt the dice.'],
              ['Build the club', 'Hits, calls and wins pay points. Spend them between games.'],
            ].map(([title, body], i) => (
              <li key={title} className="flex items-baseline gap-3">
                <span className="font-varsity text-2xl text-[var(--color-pink-deep)] tabular">{i + 1}</span>
                <span>
                  <span className="text-lg">{title}.</span>{' '}
                  <span className="normal-case font-normal text-[var(--color-ink-soft)]" style={{ fontFamily: 'var(--font-body)' }}>
                    {body}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}

        {/* Games in progress */}
        {games.length > 0 && user && (
          <section className="mt-10">
            <h2 className="text-2xl mb-3">Still playing</h2>
            <ul className="grid gap-3">
              {games.map((game) => (
                <li key={game.id}>
                  <Link
                    to={`/game/${game.id}`}
                    className="plate press flex items-center justify-between px-4 py-3"
                    style={{ '--plate': 'var(--color-yellow)' } as React.CSSProperties}
                  >
                    <span>
                      <span className="block font-cond font-extrabold text-xl uppercase">vs {opponentName(game, user.id)}</span>
                      <span className="block text-sm text-[var(--color-ink-soft)] tabular">{scoreLine(game, user.id)}</span>
                    </span>
                    <span className="font-cond font-extrabold uppercase text-[var(--color-blue)]">Resume →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Everything else */}
        <nav className="mt-10 grid grid-cols-2 gap-4" aria-label="More">
          <Link
            to="/teams"
            className="plate press p-4 min-h-[112px] flex flex-col justify-between"
            style={{ '--plate': 'var(--color-pink)' } as React.CSSProperties}
          >
            <span className="font-varsity text-xl" style={{ textTransform: 'none' }}>
              My teams
            </span>
            <span className="text-sm text-[var(--color-ink-soft)]">Edit lineups on the field</span>
          </Link>
          <Link
            to="/start"
            className="plate press p-4 min-h-[112px] flex flex-col justify-between"
            style={{ '--plate': 'var(--color-green)' } as React.CSSProperties}
          >
            <span className="font-varsity text-xl" style={{ textTransform: 'none' }}>
              New from a club
            </span>
            <span className="text-sm text-[var(--color-ink-soft)]">All 30 real rosters</span>
          </Link>
          <Link
            to="/players"
            className="col-span-2 plate press px-4 py-3 flex items-center justify-between"
            style={{ '--plate': 'var(--color-blue)' } as React.CSSProperties}
          >
            <span className="font-cond font-extrabold text-xl uppercase">Player database</span>
            <span className="text-sm text-[var(--color-ink-soft)]">Every MLB player</span>
          </Link>
        </nav>
      </main>
    </div>
  );
}
