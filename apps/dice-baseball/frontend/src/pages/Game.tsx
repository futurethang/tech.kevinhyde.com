/**
 * Game: the ballpark, the dice and one big button.
 *
 * Every roll is a show (docs/GAME-FEEL.md): the dice spin like slot reels,
 * stop with a tease, and the play lands on the field with sound and ink. The
 * show store holds what the screen shows while that happens; the game store
 * keeps the server's truth.
 *
 * Against the computer the CPU's at-bats roll themselves, one show at a time,
 * with a breath between them; a tap on the field moves things along (GAME-FEEL
 * R1, R2). "Fast" runs them as quick highlight cuts.
 *
 * Against the computer you are also the manager (docs/ARCADE-MANAGER.md): in
 * big spots the game stops between shows for a manager's call, and its grade
 * rides along with the roll. Calls, points and the stage ribbon all wait for
 * the show to settle, like the scoreboard does (GAME-FEEL H2).
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ButtonLink, ConfirmDialog } from '../components/common';
import { DicePair } from '../components/riso';
import { Ballpark, FxOverlay, GameOver, Matchup, ReelPair, RollButton, SoundToggle } from '../components/game';
import { MomentOverlay } from '../components/manager';
import { ClubhouseReport, PointPops, PointsChip, StageRibbon } from '../components/manager/GameHud';
import { usePressSlip } from '../fx/usePressSlip';
import { useQuickRoll } from '../fx/useQuickRoll';
import { useGameStore } from '../stores/gameStore';
import { useAuthStore } from '../stores/authStore';
import { useGameSession } from '../hooks/useGameSession';
import { batterNameFor, useGameDerivedState } from '../hooks/useGameDerivedState';
import { useShowStore } from '../fx/showStore';
import { audio } from '../fx/audio/engine';
import { ordinal } from '../fx/director';
import { fxTimeScale } from '../fx/settings';
import * as api from '../services/api';
import { CPU_USER_ID, type Game as GameType, type Grade, type ManagerState } from '../types';

/** A breath between the CPU's at-bats, on top of each show (GAME-FEEL R2, §10) */
const CPU_GAP_MS = { normal: 1400, fast: 120 };
/** The beat between a big spot settling on the field and the manager's call opening */
const CALL_OPEN_MS = 750;
/** The automation clock applies to the breath too (GAME-FEEL §10) */
const TIME_SCALE = fxTimeScale();

const GRADE_INK: Record<Grade, string> = {
  perfect: 'var(--color-pink)',
  good: 'var(--color-yellow)',
  miss: 'var(--color-paper-dark)',
};

function teamLabel(game: GameType | null, side: 'home' | 'visitor'): string {
  if (!game) return side === 'home' ? 'Home' : 'Visitor';
  const team = side === 'home' ? game.homeTeam : game.visitorTeam;
  const name = team?.name ?? (side === 'home' ? 'Home' : 'Visitor');
  return side === 'visitor' && game.visitorUserId === CPU_USER_ID ? `CPU ${name}` : name;
}

/** What tonight's game is, for the "Play ball!" card */
function billingFor(manager: ManagerState | null): string | undefined {
  if (!manager) return undefined;
  return manager.config.career ? `Game ${manager.config.rung + 1} of 9 · ${manager.config.stageName}` : manager.config.stageName;
}

export function Game() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const { currentGame, gameState, isMyTurn, opponentConnected, disconnectTimeout, isRolling, manager } = useGameStore();
  const { loading, error, gameEnded, winner, isCpuGame, isCpuTurn, handleRoll, rollForCpu, handleForfeit } = useGameSession(gameId);

  const display = useShowStore((s) => s.display);
  const phase = useShowStore((s) => s.phase);
  const busy = useShowStore((s) => s.busy);
  const calls = useShowStore((s) => s.calls);
  const lines = useShowStore((s) => s.lines);
  const dice = useShowStore((s) => s.dice);
  const points = useShowStore((s) => s.points);
  const pop = useShowStore((s) => s.pop);
  const { currentBatter, currentPitcher, isVisitor } = useGameDerivedState(display);

  const [fast, setFast] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [rematching, setRematching] = useState(false);

  // Manager's call: the server offers it with the play before; it is only
  // shown, and can only be answered, once that play's show has settled
  const [answeredCall, setAnsweredCall] = useState<number | null>(null);
  const [callOpen, setCallOpen] = useState(false);
  const pendingCall = manager?.pending && !gameEnded && manager.pending.id !== answeredCall ? manager.pending : null;
  const pendingCallId = pendingCall?.id ?? null;
  const callWaiting = pendingCall !== null;
  const callReady = callWaiting && !busy;
  // The ribbon counts calls as the screen has seen them, not as the server has
  const [ribbon, setRibbon] = useState<ManagerState | null>(manager);
  if (!busy && ribbon !== manager) setRibbon(manager);

  const mainRef = usePressSlip<HTMLElement>();
  const rollRef = useRef(handleRoll);
  const cpuRollRef = useRef(rollForCpu);
  const callRef = useRef({ ready: callReady, open: callOpen });
  /** Set while the CPU is between at-bats: take the next one now */
  const cpuNowRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    rollRef.current = handleRoll;
    cpuRollRef.current = rollForCpu;
    callRef.current = { ready: callReady, open: callOpen };
  });
  const quickRoll = useQuickRoll(() => rollRef.current());

  const visitorName = teamLabel(currentGame, 'visitor');
  const homeName = teamLabel(currentGame, 'home');
  const viewerSide = isVisitor ? 0 : 1;

  // Set the stage once the game has loaded
  const gameKey = currentGame?.id;
  useEffect(() => {
    const { currentGame: game, gameState: truth, manager: skipper } = useGameStore.getState();
    if (!game) return;
    useShowStore.getState().init({
      state: truth,
      viewerSide,
      teamNames: [teamLabel(game, 'visitor'), teamLabel(game, 'home')],
      batterFor: (state) => batterNameFor(game, state),
      billing: billingFor(skipper),
      points: skipper?.points ?? 0,
    });
  }, [gameKey, viewerSide]);
  useEffect(() => () => useShowStore.getState().reset(), []);

  // Between shows, the screen follows the truth
  useEffect(() => {
    useShowStore.getState().syncDisplay(gameState);
    if (manager) useShowStore.getState().syncPoints(manager.points);
  }, [gameState, manager, busy]);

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

  // A big spot: once the last play has settled and there has been a beat to
  // take in the field, the call opens by itself
  useEffect(() => {
    if (pendingCallId === null || busy || isRolling) return;
    const timer = setTimeout(() => setCallOpen(true), CALL_OPEN_MS * TIME_SCALE);
    return () => clearTimeout(timer);
  }, [pendingCallId, busy, isRolling]);

  /** The puzzle was the wind-up: the dice fly as soon as the call is made (or passed up) */
  function answerCall(grade: Grade | null) {
    if (!pendingCall) return;
    const call = grade ? { id: pendingCall.id, grade } : undefined;
    setAnsweredCall(pendingCall.id);
    setCallOpen(false);
    if (useShowStore.getState().busy) return;
    if (pendingCall.side === 'batting') {
      useShowStore.getState().launch('mine');
      handleRoll(call);
    } else {
      useShowStore.getState().launch(fast ? 'fast' : 'theirs');
      rollForCpu(call);
    }
  }

  // The computer takes its at-bats on its own, one show at a time; a tap on
  // the field skips the breath between them. It waits on a manager's call.
  useEffect(() => {
    if (!isCpuTurn || isRolling || busy || callWaiting) return;
    const go = () => {
      clearTimeout(timer);
      if (cpuNowRef.current === go) cpuNowRef.current = null;
      if (useShowStore.getState().busy) return;
      useShowStore.getState().launch(fast ? 'fast' : 'theirs');
      cpuRollRef.current();
    };
    const timer = setTimeout(go, (fast ? CPU_GAP_MS.fast : CPU_GAP_MS.normal) * TIME_SCALE);
    cpuNowRef.current = go;
    return () => {
      clearTimeout(timer);
      if (cpuNowRef.current === go) cpuNowRef.current = null;
    };
  }, [isCpuTurn, isRolling, busy, callWaiting, fast]);

  // Space or Enter rolls (a quick shake), or opens the manager's call
  const quickRollRef = useRef(quickRoll);
  useEffect(() => {
    quickRollRef.current = quickRoll;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'BUTTON', 'A'].includes(target.tagName)) return;
      // While a manager's call is up, the keys belong to it
      if (callRef.current.open) return;
      event.preventDefault();
      if (callRef.current.ready) setCallOpen(true);
      else if (useGameStore.getState().isMyTurn) quickRollRef.current();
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
      const game = manager?.config.career
        ? await api.createCareerGame(currentGame.homeTeamId)
        : await api.createCpuGame(currentGame.homeTeamId);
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
          rematchLabel={manager?.config.career ? (manager.report?.promoted ? 'Next game' : 'Run it back') : undefined}
          secondaryAction={
            manager ? (
              <ButtonLink to="/clubhouse" variant="primary" data-testid="game-to-clubhouse">
                Spend points
              </ButtonLink>
            ) : undefined
          }
        >
          {manager && <ClubhouseReport manager={manager} report={manager.report} />}
        </GameOver>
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
  const outs = state?.outs ?? 0;
  const hud = ribbon ?? manager;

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
        {hud && (
          <StageRibbon manager={hud} opponent={currentGame?.visitorTeam?.name ?? 'CPU'}>
            <PointsChip points={points} />
          </StageRibbon>
        )}
        <Ballpark
          state={state}
          visitorName={visitorName}
          homeName={homeName}
          viewerBatting={viewerBatting}
          onIdleTap={() => (callReady ? setCallOpen(true) : cpuNowRef.current?.())}
          corners={
            <>
              <Matchup batter={currentBatter} pitcher={currentPitcher} today={batterToday} battingInk={battingInk} />
              {manager && <PointPops pop={pop} />}
            </>
          }
        />

        {/* Play-by-play from the booth: the latest call leads, big */}
        <ol className="mt-4 grid gap-1.5" style={{ overflowAnchor: 'none' }} data-testid="game-play-log" aria-live="polite">
          {calls.slice(0, 6).map((entry, i) => (
            <li
              key={entry.id}
              className={`flex gap-3 items-baseline ${i === 0 ? 'animate-rise text-lg leading-snug' : i < 3 ? 'text-[15px] opacity-75' : 'text-sm opacity-50'}`}
            >
              <span className="shrink-0 font-cond font-extrabold text-sm uppercase w-9 tabular text-[var(--color-ink-soft)]">
                {entry.top ? '▲' : '▼'}
                {entry.inning}
              </span>
              <span
                className={`${i === 0 ? 'font-semibold' : ''} ${entry.good && entry.tier >= 2 && i === 0 ? 'bg-[var(--color-yellow)] px-1 -mx-1' : ''}`}
              >
                {entry.callGrade && (
                  <span
                    className="mr-1.5 px-1 border-2 border-[var(--color-ink)] font-cond font-extrabold uppercase text-xs align-middle whitespace-nowrap"
                    style={{ background: GRADE_INK[entry.callGrade] }}
                    data-testid="play-call-badge"
                  >
                    {entry.callGrade === 'miss' ? 'Missed call' : `${entry.callGrade} call`}
                  </span>
                )}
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
            {callReady ? (
              <button
                type="button"
                onClick={() => setCallOpen(true)}
                disabled={isRolling}
                className="relative block w-full min-h-[60px] select-none"
                data-testid="game-call-button"
              >
                <span
                  className="absolute inset-0 px-6 flex flex-col items-center justify-center font-cond font-extrabold uppercase tracking-wide leading-none border-[2.5px] border-[var(--color-ink)] bg-[var(--color-yellow)] animate-beacon"
                  style={{ boxShadow: '4px 4px 0 var(--color-pink)' }}
                >
                  <span className="text-2xl">Manager&rsquo;s call</span>
                  <span className="mt-1 text-[11px] tracking-[0.18em] text-[var(--color-ink-soft)]">{pendingCall?.reason}</span>
                </span>
              </button>
            ) : (
              <RollButton
                myTurn={isMyTurn}
                waitingLabel={waitingOn}
                waitingHint={isCpuTurn ? 'Tap the field to skip' : undefined}
                onThrow={() => rollRef.current()}
              />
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

      <FxOverlay />

      {callOpen && callReady && pendingCall && !isRolling && <MomentOverlay key={pendingCall.id} moment={pendingCall} onDone={answerCall} />}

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
