/**
 * The Roll button: hold to shake the dice in the cup, release to throw
 * (GAME-FEEL §1 beat 1). A ritual only (GAME-FEEL H3): holding longer changes
 * nothing but the rattle. A tap gets a short automatic shake.
 *
 * When it's your turn it breathes; left alone, the crowd starts a chant and
 * it nudges (GAME-FEEL P4).
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { audio } from '../../fx/audio/engine';
import { useShowStore } from '../../fx/showStore';
import { tensionFor } from '../../fx/tension';
import { useQuickRoll } from '../../fx/useQuickRoll';

const NUDGE_AFTER_MS = 7000;

interface RollButtonProps {
  /** It's the viewer's turn per the server */
  myTurn: boolean;
  /** Label while someone else is up */
  waitingLabel: string;
  /** Small print under the waiting label, e.g. how to move the CPU along */
  waitingHint?: string;
  /** Start the turn: called as the dice are thrown */
  onThrow: () => void;
}

export function RollButton({ myTurn, waitingLabel, waitingHint, onThrow }: RollButtonProps) {
  const phase = useShowStore((s) => s.phase);
  const display = useShowStore((s) => s.display);
  const windup = useShowStore((s) => s.windup);
  const launch = useShowStore((s) => s.launch);
  const quickRoll = useQuickRoll(onThrow);
  const held = useRef(false);
  const [nudge, setNudge] = useState(0);

  const ready = myTurn && phase === 'idle';
  const tension = tensionFor(display).level;

  // Left alone on your turn: the crowd gets restless
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      audio.play('crowd.letsGo', { gain: 0.6 });
      setNudge((n) => n + 1);
    }, NUDGE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  function throwNow() {
    if (!held.current) return;
    held.current = false;
    launch('mine');
    onThrow();
  }

  if (!myTurn && phase === 'idle') {
    return (
      <button
        type="button"
        disabled
        className="w-full min-h-[60px] px-4 inline-flex flex-col items-center justify-center font-cond font-extrabold uppercase tracking-wide leading-none border-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper-light)]"
        style={{ boxShadow: '4px 4px 0 var(--color-blue)' }}
        data-testid="game-roll-button"
      >
        <span className="max-w-full truncate text-lg opacity-60">{waitingLabel}</span>
        {waitingHint && <span className="mt-1 text-[11px] tracking-[0.18em] text-[var(--color-ink-soft)]">{waitingHint}</span>}
      </button>
    );
  }

  const label = phase === 'windup' ? 'Shake…' : phase === 'spin' ? 'Rolling…' : phase === 'idle' ? 'Roll' : '· · ·';
  const hot = ready && tension >= 3;
  const motion = phase === 'windup' ? 'animate-shake' : nudge && ready ? 'animate-nudge' : ready ? (hot ? 'animate-hot' : 'animate-breathe') : '';

  // The button's box never moves: the thumb's target stays put while the
  // printed plate inside it breathes, shakes and nudges
  return (
    <button
      type="button"
      className="relative block w-full min-h-[60px] select-none touch-none"
      disabled={!ready && phase !== 'windup'}
      onPointerDown={(e) => {
        if (!ready) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        held.current = true;
        windup();
      }}
      onPointerUp={throwNow}
      onPointerCancel={throwNow}
      onClick={(e) => {
        // Keyboard activation (Space/Enter on the focused button)
        if (e.detail === 0 && ready) quickRoll();
      }}
      data-testid="game-roll-button"
    >
      <span
        key={nudge}
        className={`absolute inset-0 px-6 flex flex-col items-center justify-center font-cond font-extrabold uppercase tracking-wide leading-none border-[2.5px] border-[var(--color-ink)] ${motion} ${
          ready || phase === 'windup' ? 'bg-[var(--color-yellow)]' : 'bg-[var(--color-paper-light)]'
        }`}
        style={{ '--plate': hot ? 'var(--color-ink)' : 'var(--color-pink)', boxShadow: '4px 4px 0 var(--plate)' } as CSSProperties}
      >
        <span className="text-2xl">{label}</span>
        {ready && <span className="mt-1 text-[11px] tracking-[0.18em] text-[var(--color-ink-soft)]">Hold to shake</span>}
        {(phase === 'spin' || phase === 'reveal' || phase === 'bumper' || phase === 'stop') && (
          <span className="mt-1 text-[11px] tracking-[0.18em] text-[var(--color-ink-soft)]">Tap the field to skip</span>
        )}
      </span>
    </button>
  );
}
