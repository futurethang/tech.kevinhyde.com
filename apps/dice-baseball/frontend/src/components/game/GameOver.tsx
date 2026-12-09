/**
 * The final: a win is the biggest show of the night (fireworks, the victory
 * organ, a count-up), a loss is short and kind (GAME-FEEL P9). Either way it
 * remembers your best moment and your star.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { audio } from '../../fx/audio/engine';
import { lastName } from '../../fx/commentary';
import { ordinal } from '../../fx/director';
import { buzz } from '../../fx/haptics';
import { useShowStore } from '../../fx/showStore';
import { prefersReducedMotion } from '../../fx/settings';
import { speak } from '../../fx/voice';
import type { GameState } from '../../types';
import { Button, ButtonLink } from '../common';
import { Linescore } from '../riso';

interface GameOverProps {
  state: GameState;
  visitorName: string;
  homeName: string;
  didWin: boolean;
  cpuWon: boolean;
  reason?: string | null;
  isCpuGame: boolean;
  rematching: boolean;
  onRematch: () => void;
  /** Overrides "Play again" (the pennant chase says what the next game is) */
  rematchLabel?: string;
  /** Sits beside Home: where the night's points get spent */
  secondaryAction?: ReactNode;
  /** Under the box score: the manager's clubhouse report */
  children?: ReactNode;
}

/** Count a score up from zero, one run at a time */
function useCountUp(target: number, delay: number): number {
  const [n, setN] = useState(prefersReducedMotion() ? target : 0);
  useEffect(() => {
    if (n >= target) return;
    const timer = setTimeout(() => {
      setN((v) => v + 1);
      audio.play('score.flip', { gain: 0.5 });
    }, n === 0 ? delay : 140);
    return () => clearTimeout(timer);
  }, [n, target, delay]);
  return n;
}

export function GameOver({ state, visitorName, homeName, didWin, cpuWon, reason, isCpuGame, rematching, onRematch, rematchLabel, secondaryAction, children }: GameOverProps) {
  const highlights = useShowStore((s) => s.highlights);
  const lines = useShowStore((s) => s.lines);
  const viewerSide = useShowStore((s) => s.viewerSide);
  const forfeit = reason && reason !== 'completed';
  // The visitors count first, then the home side climbs: the last digit decides it
  const v = useCountUp(state.scores[0], 500);
  const h = useCountUp(state.scores[1], 700 + state.scores[0] * 140);

  useEffect(() => {
    if (forfeit) return;
    const reduced = prefersReducedMotion();
    if (didWin) {
      audio.play('crowd.roar', { gain: 1 });
      audio.play('organ.victory', { gain: 0.9 }, 300);
      audio.play('fireworks', { gain: 1 }, 600);
      buzz([60, 40, 60, 40, 100, 60, 160]);
      speak({ text: 'And that is ballgame! What a win!', excitement: 2 });
      if (!reduced) {
        const set = useShowStore.setState;
        setTimeout(() => set({ burst: { key: Date.now(), tier: 4, confetti: 160, shake: 0, flash: 'var(--color-yellow)', fireworks: true } }), 350);
      }
    } else {
      audio.play('crowd.groan', { gain: 0.5 });
      audio.play('organ.inning', { gain: 0.5 }, 900);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const best = [...highlights].sort((a, b) => b.tier - a.tier)[0];
  const star = Object.entries(lines)
    .filter(([, line]) => line.side === viewerSide && line.h > 0)
    .sort(([, a], [, b]) => b.h * 2 + b.hr * 3 - (a.h * 2 + a.hr * 3))[0];

  const headline = didWin ? 'You win!' : cpuWon ? 'CPU wins' : 'Tough loss';

  return (
    <main className="flex-1 max-w-xl w-full mx-auto px-4 py-10">
      <div className="text-center">
        <p className="font-cond font-extrabold uppercase tracking-[0.2em] text-[var(--color-ink-soft)]">Final</p>
        <h1
          className={`mt-2 inline-block font-varsity text-6xl ${didWin ? 'animate-stamp-legend misprint' : 'animate-stamp misprint-blue'}`}
          style={{ textTransform: 'none' }}
        >
          {headline}
        </h1>
        <p className="mt-4 font-varsity text-5xl tabular" aria-label={`${state.scores[0]} to ${state.scores[1]}`}>
          <span key={`v${v}`} className="animate-flip">{v}</span>
          <span className="mx-3 text-[var(--color-ink-faint)]">–</span>
          <span key={`h${h}`} className="animate-flip">{h}</span>
        </p>
        {forfeit && (
          <p className="mt-2 font-cond font-bold uppercase text-[var(--color-ink-soft)]">
            {reason === 'forfeit' ? 'By forfeit' : 'Opponent left the game'}
          </p>
        )}
      </div>

      <div className="mt-8">
        <Linescore state={state} visitorName={visitorName} homeName={homeName} />
      </div>

      {(best || star) && (
        <div className="mt-6 grid gap-3">
          {best && (
            <div className="plate p-3 animate-rise" style={{ '--plate': 'var(--color-pink)' } as CSSProperties} data-testid="game-best-moment">
              <p className="font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-pink-deep)]">
                Your play of the game · {best.top ? '▲' : '▼'}
                {ordinal(best.inning)}
              </p>
              <p className="font-varsity text-2xl leading-tight" style={{ textTransform: 'none' }}>
                {best.headline}
              </p>
              <p className="text-sm text-[var(--color-ink-soft)]">{best.text}</p>
            </div>
          )}
          {star && (
            <div className="plate p-3 animate-rise" style={{ '--plate': 'var(--color-yellow)', animationDelay: '120ms' } as CSSProperties}>
              <p className="font-cond font-extrabold uppercase text-xs tracking-[0.18em] text-[var(--color-ink-soft)]">Your star</p>
              <p className="font-cond font-extrabold text-2xl uppercase leading-tight">
                {lastName(star[0])}{' '}
                <span className="text-[var(--color-ink-soft)] tabular">
                  {star[1].h}-for-{star[1].ab}
                  {star[1].hr ? ` · ${star[1].hr} HR` : ''}
                </span>
              </p>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 font-cond font-bold uppercase">
        {(['visitor', 'home'] as const).map((side, i) => {
          const stats = state.teamStats?.[i];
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

      {children && <div className="mt-6">{children}</div>}

      <div className="mt-10 grid gap-4">
        <Button variant="roll" size="lg" onClick={onRematch} isLoading={rematching} data-testid="game-rematch" className={didWin ? 'animate-breathe' : ''}>
          {rematchLabel ?? (isCpuGame ? 'Play again' : 'New game')}
        </Button>
        {secondaryAction ? (
          <div className="grid grid-cols-2 gap-4">
            {secondaryAction}
            <ButtonLink to="/" variant="secondary">
              Home
            </ButtonLink>
          </div>
        ) : (
          <ButtonLink to="/" variant="secondary">
            Home
          </ButtonLink>
        )}
      </div>
    </main>
  );
}
