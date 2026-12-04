/**
 * Game: the ballpark, the dice and one big button.
 *
 * Against the computer the CPU's at-bats roll themselves, one at a time, so
 * every play still lands on the field; "Fast" speeds them up.
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Button, ButtonLink, ConfirmDialog } from '../components/common';
import { DicePair, Field, Linescore } from '../components/riso';
import { useGameStore } from '../stores/gameStore';
import { useAuthStore } from '../stores/authStore';
import { useGameSession } from '../hooks/useGameSession';
import { useGameDerivedState } from '../hooks/useGameDerivedState';
import * as api from '../services/api';
import { CPU_USER_ID, type Game as GameType, type MLBPlayer, type OutcomeType } from '../types';

const OUTCOME: Record<OutcomeType, { label: string; ink: string; hit: boolean }> = {
  homeRun: { label: 'Home run!', ink: 'var(--color-pink)', hit: true },
  triple: { label: 'Triple!', ink: 'var(--color-pink)', hit: true },
  double: { label: 'Double!', ink: 'var(--color-yellow)', hit: true },
  single: { label: 'Single', ink: 'var(--color-yellow)', hit: true },
  walk: { label: 'Walk', ink: 'var(--color-green)', hit: false },
  strikeout: { label: 'Strike 3!', ink: 'var(--color-blue)', hit: false },
  groundOut: { label: 'Grounder', ink: 'var(--color-paper-light)', hit: false },
  flyOut: { label: 'Fly out', ink: 'var(--color-paper-light)', hit: false },
};

const CPU_PACE_MS = { normal: 1200, fast: 350 };

function ordinal(n: number): string {
  const suffix = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

function teamLabel(game: GameType | null, side: 'home' | 'visitor'): string {
  if (!game) return side === 'home' ? 'Home' : 'Visitor';
  const team = side === 'home' ? game.homeTeam : game.visitorTeam;
  const name = team?.name ?? (side === 'home' ? 'Home' : 'Visitor');
  return side === 'visitor' && game.visitorUserId === CPU_USER_ID ? `CPU ${name}` : name;
}

function batterLine(player: MLBPlayer | null): string {
  const b = player?.battingStats;
  if (!b) return 'League avg';
  return `${b.avg.toFixed(3).replace(/^0/, '')} AVG · ${b.ops.toFixed(3).replace(/^0/, '')} OPS`;
}

function pitcherLine(player: MLBPlayer | null): string {
  const p = player?.pitchingStats;
  if (!p) return 'League avg';
  return `${p.era.toFixed(2)} ERA · ${p.whip.toFixed(2)} WHIP`;
}

export function Game() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const {
    currentGame,
    gameState,
    playLog,
    isMyTurn,
    opponentConnected,
    disconnectTimeout,
    isRolling,
    lastRoll,
    lastOutcome,
  } = useGameStore();

  const {
    loading,
    error,
    gameEnded,
    winner,
    isResultHold,
    isCpuGame,
    isCpuTurn,
    handleRoll,
    rollForCpu,
    handleForfeit,
  } = useGameSession(gameId);
  const { currentBatter, currentPitcher } = useGameDerivedState();

  const [fast, setFast] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [rematching, setRematching] = useState(false);
  const rollRef = useRef(handleRoll);
  const cpuRollRef = useRef(rollForCpu);
  useEffect(() => {
    rollRef.current = handleRoll;
    cpuRollRef.current = rollForCpu;
  });

  // The computer takes its at-bats on its own, paced so each one is seen
  useEffect(() => {
    if (!isCpuTurn || isRolling || isResultHold) return;
    const timer = setTimeout(() => cpuRollRef.current(), fast ? CPU_PACE_MS.fast : CPU_PACE_MS.normal);
    return () => clearTimeout(timer);
  }, [isCpuTurn, isRolling, isResultHold, fast, playLog.length]);

  // Space or Enter rolls
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'BUTTON', 'A'].includes(target.tagName)) return;
      event.preventDefault();
      rollRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center" data-testid="game-loading">
        <div className="text-center">
          <DicePair roll={null} rolling />
          <p className="mt-6 font-cond font-extrabold text-xl uppercase">Taking the field…</p>
        </div>
      </div>
    );
  }

  if (error && !currentGame) {
    return (
      <div className="min-h-screen grid place-items-center p-6" data-testid="game-error">
        <div className="plate p-6 max-w-sm text-center" style={{ '--plate': 'var(--color-red)' } as CSSProperties}>
          <h2 className="font-varsity text-3xl" style={{ textTransform: 'none' }}>
            Rain delay
          </h2>
          <p className="mt-3 text-[var(--color-ink-soft)]">{error}</p>
          <ButtonLink to="/" className="mt-6 w-full">
            Back home
          </ButtonLink>
        </div>
      </div>
    );
  }

  const visitorName = teamLabel(currentGame, 'visitor');
  const homeName = teamLabel(currentGame, 'home');

  async function rematch() {
    if (!currentGame) return;
    if (!isCpuGame) {
      navigate('/play');
      return;
    }
    setRematching(true);
    try {
      const game = await api.createCpuGame(currentGame.homeTeamId);
      navigate(`/game/${game.id}`);
    } catch (err) {
      toast.error((err as { message?: string })?.message || 'Could not start a new game');
      setRematching(false);
    }
  }

  if (gameEnded && gameState) {
    const didWin = winner === user?.id;
    const cpuWon = winner === CPU_USER_ID;
    const reason = currentGame?.endReason;
    const headline = didWin ? 'You win!' : cpuWon ? 'CPU wins' : 'Tough loss';
    return (
      <div className="min-h-screen flex flex-col" data-testid="game-over-screen">
        <main className="flex-1 max-w-xl w-full mx-auto px-4 py-10">
          <div className="text-center">
            <p className="font-cond font-extrabold uppercase tracking-[0.2em] text-[var(--color-ink-soft)]">Final</p>
            <h1
              className={`mt-2 inline-block font-varsity text-6xl animate-stamp ${didWin ? 'misprint' : 'misprint-blue'}`}
              style={{ textTransform: 'none' }}
            >
              {headline}
            </h1>
            <p className="mt-4 font-varsity text-5xl tabular">
              {gameState.scores[0]}
              <span className="mx-3 text-[var(--color-ink-faint)]">–</span>
              {gameState.scores[1]}
            </p>
            {reason && reason !== 'completed' && (
              <p className="mt-2 font-cond font-bold uppercase text-[var(--color-ink-soft)]">
                {reason === 'forfeit' ? 'By forfeit' : 'Opponent left the game'}
              </p>
            )}
          </div>

          <div className="mt-8">
            <Linescore state={gameState} visitorName={visitorName} homeName={homeName} />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 font-cond font-bold uppercase">
            {(['visitor', 'home'] as const).map((side, i) => {
              const stats = gameState.teamStats?.[i];
              return (
                <div key={side} className="plate p-3" style={{ '--plate': i ? 'var(--color-pink)' : 'var(--color-yellow)' } as CSSProperties}>
                  <p className="truncate text-lg">{i ? homeName : visitorName}</p>
                  <p className="text-sm text-[var(--color-ink-soft)] tabular">
                    {stats?.hits ?? 0} H · {stats?.homeRuns ?? 0} HR · {stats?.walks ?? 0} BB · {stats?.strikeouts ?? 0} K
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-10 grid gap-4">
            <Button variant="roll" size="lg" onClick={rematch} isLoading={rematching} data-testid="game-rematch">
              {isCpuGame ? 'Play again' : 'New game'}
            </Button>
            <ButtonLink to="/" variant="secondary">
              Home
            </ButtonLink>
          </div>
        </main>
      </div>
    );
  }

  const state = gameState;
  const outcome = lastOutcome ? OUTCOME[lastOutcome] : null;
  const latest = playLog[playLog.length - 1];
  const battingInk = state?.isTopOfInning ? 'var(--color-blue)' : 'var(--color-pink)';
  const battingName = state?.isTopOfInning ? visitorName : homeName;
  const waitingOn = isCpuTurn ? `${battingName} batting…` : `Waiting for ${battingName}…`;

  return (
    <div className="min-h-[100dvh] flex flex-col" style={{ overflowAnchor: 'none' }} data-testid="game-screen">
      <div className="sr-only" data-testid="game-inning-label">
        {state?.isTopOfInning ? 'top' : 'bottom'}-{state?.inning || 1}
      </div>

      {/* Inning bar */}
      <header className="sticky top-0 z-30 bg-[var(--color-paper)] border-b-[2.5px] border-[var(--color-ink)]">
        <div className="max-w-xl mx-auto h-14 px-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Home"
            className="h-11 w-11 grid place-items-center"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
              <path strokeLinecap="square" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex items-center gap-4">
            <span className="font-varsity text-2xl tabular" aria-label={`${state?.isTopOfInning ? 'Top' : 'Bottom'} of the ${ordinal(state?.inning ?? 1)}`}>
              <span className="text-[var(--color-pink-deep)] mr-1">{state?.isTopOfInning ? '▲' : '▼'}</span>
              {ordinal(state?.inning ?? 1)}
            </span>
            <span className="flex items-center gap-1.5" aria-label={`${state?.outs ?? 0} out`}>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={`h-4 w-4 rounded-full border-[2.5px] border-[var(--color-ink)] ${
                    i < (state?.outs ?? 0) ? 'bg-[var(--color-red)]' : 'bg-transparent'
                  }`}
                />
              ))}
              <span className="ml-1 font-cond font-extrabold uppercase text-sm">Out</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmForfeit(true)}
            className="h-11 px-2 font-cond font-extrabold uppercase text-sm underline decoration-2 underline-offset-4 decoration-[var(--color-red)]"
          >
            Forfeit
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 pt-4 pb-40">
        {state && <Linescore state={state} visitorName={visitorName} homeName={homeName} live />}

        {/* Field with the result stamped over it */}
        <div className="relative mt-4">
          <Field
            mode="game"
            bases={state?.bases ?? [false, false, false]}
            runnerColor={battingInk}
            batter={currentBatter?.fullName}
          />
          {outcome && latest && (
            <div
              key={latest.id}
              className="absolute left-1/2 top-[30%] -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              data-testid="game-outcome"
            >
              <div
                className="animate-stamp px-4 py-2 border-[3px] border-[var(--color-ink)] font-varsity text-3xl whitespace-nowrap"
                style={{ background: outcome.ink, boxShadow: '4px 4px 0 var(--color-ink)', textTransform: 'none' }}
              >
                {outcome.label}
                {latest.runsScored > 0 && (
                  <span className="ml-2 align-middle font-cond font-extrabold text-xl">
                    +{latest.runsScored} {latest.runsScored === 1 ? 'run' : 'runs'}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Matchup */}
        <div className="mt-2 grid grid-cols-2 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper-light)]">
          <div className="p-3 border-r-[2.5px] border-[var(--color-ink)]">
            <p className="font-cond font-extrabold uppercase text-xs tracking-[0.15em]" style={{ color: battingInk }}>
              At bat
            </p>
            <p className="font-cond font-extrabold text-xl uppercase leading-tight truncate" data-testid="game-batter">
              {currentBatter?.fullName ?? '—'}
            </p>
            <p className="text-sm text-[var(--color-ink-soft)] tabular">{batterLine(currentBatter)}</p>
          </div>
          <div className="p-3">
            <p className="font-cond font-extrabold uppercase text-xs tracking-[0.15em] text-[var(--color-ink-soft)]">Pitching</p>
            <p className="font-cond font-extrabold text-xl uppercase leading-tight truncate">{currentPitcher?.fullName ?? '—'}</p>
            <p className="text-sm text-[var(--color-ink-soft)] tabular">{pitcherLine(currentPitcher)}</p>
          </div>
        </div>

        {/* Play-by-play */}
        <ol className="mt-5 grid gap-2" style={{ overflowAnchor: 'none' }} data-testid="game-play-log" aria-live="polite">
          {playLog
            .slice(-4)
            .reverse()
            .map((entry, i) => (
              <li
                key={entry.id}
                className={`flex gap-3 items-baseline ${i === 0 ? 'animate-rise' : 'opacity-70'}`}
              >
                <span className="shrink-0 font-cond font-extrabold text-sm uppercase w-12 tabular text-[var(--color-ink-soft)]">
                  {entry.isTopOfInning ? '▲' : '▼'}
                  {entry.inning}
                </span>
                <span className={i === 0 ? 'font-semibold' : ''}>{entry.description}</span>
              </li>
            ))}
        </ol>
      </main>

      {/* Dice dock */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-[var(--color-paper)] border-t-[2.5px] border-[var(--color-ink)] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-4">
          <DicePair roll={lastRoll} rollId={playLog.length} rolling={isRolling && !isResultHold} size={52} />
          <div className="flex-1 grid gap-2">
            {isMyTurn ? (
              <Button
                variant="roll"
                size="lg"
                className="w-full"
                onClick={handleRoll}
                disabled={isRolling || isResultHold}
                data-testid="game-roll-button"
              >
                {isRolling ? 'Rolling…' : 'Roll'}
              </Button>
            ) : (
              <Button variant="secondary" size="lg" className="w-full" disabled data-testid="game-roll-button">
                <span className="truncate text-lg">{waitingOn}</span>
              </Button>
            )}
            {isCpuGame && (
              <button
                type="button"
                onClick={() => setFast((f) => !f)}
                aria-pressed={fast}
                className="self-center font-cond font-extrabold uppercase text-sm underline decoration-2 underline-offset-4 decoration-[var(--color-pink)]"
                data-testid="game-cpu-speed"
              >
                CPU pace: {fast ? 'Fast ⏩' : 'Normal'}
              </button>
            )}
          </div>
        </div>
        {error && <p className="max-w-xl mx-auto px-4 pb-2 text-sm font-bold text-[var(--color-red)]">{error}</p>}
      </div>

      {!opponentConnected && !isCpuGame && (
        <div
          className="fixed top-14 inset-x-0 z-40 bg-[var(--color-yellow)] border-b-[2.5px] border-[var(--color-ink)] p-2 text-center font-cond font-extrabold uppercase"
          data-testid="game-opponent-disconnected"
        >
          Opponent stepped away
          {disconnectTimeout ? ` · forfeits in ${Math.ceil(disconnectTimeout / 1000)}s` : ''}
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmForfeit}
        title="Forfeit this game?"
        message="It counts as a loss. Your opponent wins."
        confirmText="Forfeit"
        cancelText="Keep playing"
        confirmVariant="danger"
        onCancel={() => setConfirmForfeit(false)}
        onConfirm={() => {
          setConfirmForfeit(false);
          handleForfeit();
        }}
      />
    </div>
  );
}
