/**
 * The manager's call: the game stops, the manager gets a briefing, plays one
 * short puzzle, and the result is stamped before the dice roll.
 *
 * Unlike the shake (GAME-FEEL H3) this is real skill: the grade is sent with
 * the roll and the server tilts that one at-bat by what the briefing says
 * (GAME-FEEL H6). It borrows the show's sounds rather than adding its own.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Grade, Moment, MomentKind } from '../../types';
import { Button } from '../common';
import { Shift } from './Shift';
import { Signs } from './Signs';
import { Timing } from './Timing';
import { audio } from '../../fx/audio/engine';
import { buzz } from '../../fx/haptics';

const COPY: Record<MomentKind, { title: string; how: string; ink: string }> = {
  greenLight: {
    title: 'Green light',
    how: 'Your hitter is looking for one pitch. Stop the ball in the pink and he gets it.',
    ink: 'var(--color-pink)',
  },
  moundVisit: {
    title: 'Mound visit',
    how: 'Walk out and settle your pitcher. Stop the ball in the blue to calm him down.',
    ink: 'var(--color-blue)',
  },
  signs: {
    title: 'Flash the signs',
    how: 'Your third-base coach runs through the signs. Watch, then give them back in order.',
    ink: 'var(--color-yellow)',
  },
  shift: {
    title: 'Set the defence',
    how: 'The spray chart flashes once. Shade the part of the outfield he hits to most.',
    ink: 'var(--color-green)',
  },
};

const RESULT: Record<Grade, { stamp: string; ink: string; batting: string; fielding: string; points: number }> = {
  perfect: { stamp: 'Perfect call!', ink: 'var(--color-pink)', batting: 'Big edge for your hitter', fielding: 'Big edge for your pitcher', points: 60 },
  good: { stamp: 'Good call', ink: 'var(--color-yellow)', batting: 'A little edge for your hitter', fielding: 'A little edge for your pitcher', points: 30 },
  miss: { stamp: 'Missed it', ink: 'var(--color-paper-dark)', batting: 'They have the edge this time', fielding: 'Their hitter has the edge', points: 0 },
};

const RESULT_HOLD_MS = 1150;

interface MomentOverlayProps {
  moment: Moment;
  /** Called with the grade, or null when the manager lets them play. */
  onDone: (grade: Grade | null) => void;
}

export function MomentOverlay({ moment, onDone }: MomentOverlayProps) {
  const [phase, setPhase] = useState<'brief' | 'play' | 'result'>('brief');
  const [grade, setGrade] = useState<Grade | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  const copy = COPY[moment.kind];

  const graded = useCallback((result: Grade) => {
    setGrade(result);
    buzz(result === 'perfect' ? [20, 40, 60] : result === 'good' ? 25 : [60, 30, 60]);
    // Let the puzzle show its own answer for a beat before the stamp lands
    audio.play('stamp.thud', { gain: 0.8 }, 380);
    if (result === 'perfect') {
      audio.play('chime.run', { gain: 0.55, pitch: 7 }, 470);
      audio.play('chime.run', { gain: 0.55, pitch: 12 }, 570);
      audio.play('crowd.cheer', { gain: 0.5 }, 450);
    } else if (result === 'good') {
      audio.play('chime.run', { gain: 0.45, pitch: 4 }, 470);
    } else {
      audio.play('organ.womp', { gain: 0.45 }, 470);
    }
    setTimeout(() => setPhase('result'), 380);
    setTimeout(() => onDoneRef.current(result), 380 + RESULT_HOLD_MS);
  }, []);

  useEffect(() => {
    if (phase !== 'brief') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
      event.preventDefault();
      audio.play('ui.tap', { gain: 0.6 });
      setPhase('play');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  // The organ stabs and the crowd leans in: the game has stopped for you
  useEffect(() => {
    audio.play('organ.stab', { gain: 0.6 });
    audio.play('crowd.ohh', { gain: 0.35 }, 200);
  }, []);

  function start() {
    audio.play('ui.tap', { gain: 0.6 });
    setPhase('play');
  }

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const result = grade ? RESULT[grade] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="moment-title"
      data-testid="moment-overlay"
      data-kind={moment.kind}
      data-phase={phase}
    >
      <div className="absolute inset-0 bg-[var(--color-ink)]/75 halftone text-[var(--color-paper)]/25" />
      <div
        className="relative w-full max-w-xl bg-[var(--color-paper)] border-[3px] border-[var(--color-ink)] animate-call-in sm:mx-4"
        style={{ boxShadow: `0 -8px 0 ${copy.ink}, 8px 0 0 ${copy.ink}` } as CSSProperties}
      >
        {/* Ticket header */}
        <div className="flex items-stretch border-b-[3px] border-[var(--color-ink)]">
          <div className="shrink-0 px-3 py-2 grid place-items-center bg-[var(--color-ink)] text-[var(--color-yellow)] font-cond font-extrabold uppercase text-sm leading-tight tracking-[0.12em] text-center">
            <span>
              Manager&rsquo;s
              <br />
              call
            </span>
          </div>
          <div className="flex-1 px-4 py-2.5 min-w-0" style={{ background: copy.ink }}>
            <p className="font-cond font-extrabold uppercase text-sm tracking-[0.16em]">{moment.reason}</p>
            <h2 id="moment-title" className="font-varsity text-[26px] leading-none whitespace-nowrap" style={{ textTransform: 'none' }}>
              {copy.title}
            </h2>
          </div>
        </div>

        <div className="relative px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] min-h-[300px] flex flex-col">
          {phase === 'brief' && (
            <div className="flex-1 flex flex-col animate-rise">
              <p className="text-xl font-semibold leading-snug">{copy.how}</p>
              <ul className="mt-4 grid grid-cols-3 gap-2 font-cond font-extrabold uppercase text-sm text-center">
                {(['perfect', 'good', 'miss'] as const).map((g) => (
                  <li key={g} className="border-[2.5px] border-[var(--color-ink)] py-2" style={{ background: RESULT[g].ink }}>
                    <span className="block text-base">{g === 'miss' ? 'Miss' : g}</span>
                    <span className="block tabular text-[var(--color-ink-soft)]">
                      {g === 'perfect' ? 'Big edge · +60' : g === 'good' ? 'Edge · +30' : 'Edge to them'}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-5 grid gap-3">
                <Button variant="roll" size="lg" className="w-full" onClick={start} data-testid="moment-start">
                  Make the call
                </Button>
                <button
                  type="button"
                  onClick={() => onDone(null)}
                  className="justify-self-center font-cond font-extrabold uppercase text-sm underline decoration-2 underline-offset-4 decoration-[var(--color-ink-faint)] text-[var(--color-ink-soft)]"
                  data-testid="moment-skip"
                >
                  Let them play
                </button>
              </div>
            </div>
          )}

          {phase !== 'brief' && (
            <div className={`flex-1 flex flex-col justify-center ${phase === 'result' ? 'opacity-30' : ''}`}>
              {moment.kind === 'signs' ? (
                <Signs moment={moment} onGrade={graded} />
              ) : moment.kind === 'shift' ? (
                <Shift moment={moment} onGrade={graded} />
              ) : (
                <Timing moment={moment} ink={copy.ink} onGrade={graded} />
              )}
            </div>
          )}

          {phase === 'result' && result && (
            <div className="absolute inset-0 grid place-items-center pointer-events-none" data-testid="moment-result" data-grade={grade}>
              <div className="text-center">
                <div
                  className="inline-block animate-stamp px-5 py-3 border-[3px] border-[var(--color-ink)] font-varsity text-4xl whitespace-nowrap"
                  style={{ background: result.ink, boxShadow: '6px 6px 0 var(--color-ink)', textTransform: 'none' }}
                >
                  {result.stamp}
                </div>
                <p className="mt-5 font-cond font-extrabold uppercase text-lg animate-rise" style={{ animationDelay: '180ms' }}>
                  {moment.side === 'batting' ? result.batting : result.fielding}
                  {result.points > 0 && <span className="ml-2 px-2 py-0.5 bg-[var(--color-ink)] text-[var(--color-yellow)] tabular">+{result.points}</span>}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
