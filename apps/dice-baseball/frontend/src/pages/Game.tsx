/**
 * Game: the ballpark, the dice and one big button.
 *
 * Every roll is a show (docs/GAME-FEEL.md): the dice spin like slot reels,
 * stop with a tease, and the play lands on the field with sound and ink. The
 * show store holds what the screen shows while that happens; the game store
 * keeps the server's truth.
 *
 * Against the computer the CPU's at-bats roll themselves, one show at a time;
 * "Fast" runs them as quick highlight cuts.
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ButtonLink, ConfirmDialog } from '../components/common';
import { DicePair } from '../components/riso';
import { Ballpark, FxOverlay, GameOver, ReelPair, RollButton, SoundToggle } from '../components/game';
import { usePressSlip } from '../fx/usePressSlip';
import { useQuickRoll } from '../fx/useQuickRoll';
import { useGameStore } from '../stores/gameStore';
import { useAuthStore } from '../stores/authStore';
import { useGameSession } from '../hooks/useGameSession';
import { batterNameFor, useGameDerivedState } from '../hooks/useGameDerivedState';
import { useShowStore } from '../fx/showStore';
import { audio } from '../fx/audio/engine';
import { ordinal } from '../fx/director';
import * as api from '../services/api';
import { CPU_USER_ID, type Game as GameType, type MLBPlayer } from '../types';

/** A breath between the CPU's at-bats, on top of each show */
const CPU_GAP_MS = { normal: 550, fast: 120 };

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

  const { currentGame, gameState, isMyTurn, opponentConnected, disconnectTimeout, isRolling } = useGameStore();
  const { loading, error, gameEnded, winner, isCpuGame, isCpuTurn, handleRoll, rollForCpu, handleForfeit } = useGameSession(gameId);

  const display = useShowStore((s) => s.display);
  const phase = useShowStore((s) => s.phase);
  const busy = useShowStore((s) => s.busy);
  const calls = useShowStore((s) => s.calls);
  const lines = useShowStore((s) => s.lines);
  const dice = useShowStore((s) => s.dice);
  const { currentBatter, currentPitcher, isVisitor } = useGameDerivedState(display);

  const [fast, setFast] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [rematching, setRematching] = useState(false);
  const mainRef = usePressSlip<HTMLElement>();
  const rollRef = useRef(handleRoll);
  const cpuRollRef = useRef(rollForCpu);
  useEffect(() => {
    rollRef.current = handleRoll;
    cpuRollRef.current = rollForCpu;
  });
  const quickRoll = useQuickRoll(() => rollRef.current());

  const visitorName = teamLabel(currentGame, 'visitor');
  const homeName = teamLabel(currentGame, 'home');
  const viewerSide = isVisitor ? 0 : 1;

  // Set the stage once the game has loaded
  const gameKey = currentGame?.id;
  useEffect(() => {
    const game = useGameStore.getState().currentGame;
    if (!game) return;
    useShowStore.getState().init({
      state: useGameStore.getState().gameState,
      viewerSide,
      teamNames: [teamLabel(game, 'visitor'), teamLabel(game, 'home')],
      batterFor: (state) => batterNameFor(game, state),
    });
  }, [gameKey, viewerSide]);
  useEffect(() => () => useShowStore.getState().reset(), []);

  // Between shows, the screen follows the truth
  useEffect(() => {
    useShowStore.getState().syncDisplay(gameState);
  }, [gameState, busy]);

  // Audio may only start from a gesture: the first touch anywhere unlocks it
  useEffect(() => {
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // The computer takes its at-bats on its own, one show at a time
  useEffect(() => {
    if (!isCpuTurn || isRolling || busy) return;
    const timer = setTimeout(() => {
      if (useShowStore.getState().busy) return;
      useShowStore.getState().launch(fast ? 'fast' : 'theirs');
      cpuRollRef.current();
    }, fast ? CPU_GAP_MS.fast : CPU_GAP_MS.normal);
    return () => clearTimeout(timer);
  }, [isCpuTurn, isRolling, busy, fast]);

  // Space or Enter rolls (a quick shake)
  const quickRollRef = useRef(quickRoll);
  useEffect(() => {
    quickRollRef.current = quickRoll;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'BUTTON', 'A'].includes(target.tagName)) return;
      event.preventDefault();
      if (useGameStore.getState().isMyTurn) quickRollRef.current();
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

  // The final play gets its whole show before the final screen
  if (gameEnded && gameState && !busy) {
    return (
      <div className="min-h-screen flex flex-col" data-testid="game-over-screen">
        <GameOver
          state={gameState}
          visitorName={visitorName}
          homeName={homeName}
          didWin={winner === user?.id}
          cpuWon={winner === CPU_USER_ID}
          reason={currentGame?.endReason}
          isCpuGame={isCpuGame}
          rematching={rematching}
          onRematch={rematch}
        />
        <FxOverlay />
      </div>
    );
  }

  const state = display ?? gameState;
  const battingInk = state?.isTopOfInning ? 'var(--color-blue)' : 'var(--color-pink)';
  const battingName = state?.isTopOfInning ? visitorName : homeName;
  const viewerBatting = !!state && (state.isTopOfInning ? 0 : 1) === viewerSide;
  const waitingOn = isCpuTurn ? `${battingName} batting…` : `Waiting for ${battingName}…`;
  const batterToday = currentBatter ? lines[currentBatter.fullName] : undefined;
  const hot = !!batterToday && batterToday.h >= 2;
  const outs = state?.outs ?? 0;

  return (
    <div className="min-h-[100dvh] flex flex-col" style={{ overflowAnchor: 'none' }} data-testid="game-screen" data-phase={phase}>
      <div className="sr-only" data-testid="game-inning-label">
        {state?.isTopOfInning ? 'top' : 'bottom'}-{state?.inning || 1}
      </div>

      {/* Inning bar */}
      <header className="sticky top-0 z-30 bg-[var(--color-paper)] border-b-[2.5px] border-[var(--color-ink)]">
        <div className="max-w-xl mx-auto h-14 px-2 flex items-center justify-between gap-1">
          <button type="button" onClick={() => navigate('/')} aria-label="Home" className="h-11 w-11 grid place-items-center">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
              <path strokeLinecap="square" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex items-center gap-3">
            <span
              key={`${state?.inning}-${state?.isTopOfInning}`}
              className="font-varsity text-2xl tabular animate-walk-up"
              aria-label={`${state?.isTopOfInning ? 'Top' : 'Bottom'} of the ${ordinal(state?.inning ?? 1)}`}
            >
              <span className="text-[var(--color-pink-deep)] mr-1">{state?.isTopOfInning ? '▲' : '▼'}</span>
              {ordinal(state?.inning ?? 1)}
            </span>
            <span className="flex items-center gap-1.5" aria-label={`${outs} out`} data-testid="game-outs">
              {[0, 1, 2].map((i) => (
                <span
                  key={`${i}-${i < outs}`}
                  className={`h-4 w-4 rounded-full border-[2.5px] border-[var(--color-ink)] ${i < outs ? 'bg-[var(--color-red)] animate-out-pop' : 'bg-transparent'}`}
                />
              ))}
              <span className="ml-1 font-cond font-extrabold uppercase text-sm">Out</span>
            </span>
          </div>
          <div className="flex items-center">
            <SoundToggle />
            <button
              type="button"
              onClick={() => setConfirmForfeit(true)}
              className="h-11 px-1.5 font-cond font-extrabold uppercase text-sm underline decoration-2 underline-offset-4 decoration-[var(--color-red)]"
            >
              Forfeit
            </button>
          </div>
        </div>
      </header>

      <main ref={mainRef} className="flex-1 max-w-xl w-full mx-auto px-4 pt-4 pb-40">
        <Ballpark
          state={state}
          visitorName={visitorName}
          homeName={homeName}
          viewerBatting={viewerBatting}
          batterName={currentBatter?.fullName}
        />

        {/* Matchup */}
        <div className="mt-2 grid grid-cols-2 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper-light)]">
          <div className="p-3 border-r-[2.5px] border-[var(--color-ink)] min-w-0">
            <p className="font-cond font-extrabold uppercase text-xs tracking-[0.15em] flex items-center gap-2" style={{ color: battingInk }}>
              At bat
              {hot && (
                <span className="px-1 bg-[var(--color-pink)] text-[var(--color-ink)] border border-[var(--color-ink)] animate-meter-blink" data-testid="hot-bat">
                  On fire
                </span>
              )}
            </p>
            <p key={currentBatter?.fullName} className="font-cond font-extrabold text-xl uppercase leading-tight truncate animate-walk-up" data-testid="game-batter">
              {currentBatter?.fullName ?? '—'}
            </p>
            <p className="text-sm text-[var(--color-ink-soft)] tabular">
              {batterToday && batterToday.ab > 0
                ? `${batterToday.h}-for-${batterToday.ab} today${batterToday.hr ? ` · ${batterToday.hr} HR` : ''}`
                : batterLine(currentBatter)}
            </p>
          </div>
          <div className="p-3 min-w-0">
            <p className="font-cond font-extrabold uppercase text-xs tracking-[0.15em] text-[var(--color-ink-soft)]">Pitching</p>
            <p className="font-cond font-extrabold text-xl uppercase leading-tight truncate">{currentPitcher?.fullName ?? '—'}</p>
            <p className="text-sm text-[var(--color-ink-soft)] tabular">{pitcherLine(currentPitcher)}</p>
          </div>
        </div>

        {/* Play-by-play from the booth */}
        <ol className="mt-5 grid gap-2" style={{ overflowAnchor: 'none' }} data-testid="game-play-log" aria-live="polite">
          {calls.slice(0, 5).map((entry, i) => (
            <li key={entry.id} className={`flex gap-3 items-baseline ${i === 0 ? 'animate-rise' : 'opacity-70'}`}>
              <span className="shrink-0 font-cond font-extrabold text-sm uppercase w-10 tabular text-[var(--color-ink-soft)]">
                {entry.top ? '▲' : '▼'}
                {entry.inning}
              </span>
              <span
                className={`${i === 0 ? 'font-semibold' : ''} ${entry.good && entry.tier >= 2 && i === 0 ? 'bg-[var(--color-yellow)] px-1 -mx-1' : ''}`}
              >
                {entry.text}
              </span>
            </li>
          ))}
        </ol>
      </main>

      {/* Dice dock */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-[var(--color-paper)] border-t-[2.5px] border-[var(--color-ink)] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-5">
          <ReelPair size={52} hidden={dice.stage} />
          <div className="flex-1 grid gap-2 min-w-0">
            <RollButton myTurn={isMyTurn} waitingLabel={waitingOn} onThrow={() => rollRef.current()} />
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

      <FxOverlay />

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
