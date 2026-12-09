/**
 * What sits on top of the field during a show: the outcome stamp and its
 * starburst, the inning bumper, and, between plays, the tension banner.
 */

import { useEffect, type CSSProperties } from 'react';
import { audio } from '../../fx/audio/engine';
import { useShowStore } from '../../fx/showStore';
import { tensionFor } from '../../fx/tension';
import { useSoundSettings } from '../../fx/settings';

/** Headline size by tier, in px; long headlines shrink to fit the field */
const STAMP_PX = [30, 36, 48, 56, 64];
/** Average width of a varsity glyph, in em */
const GLYPH_EM = 0.64;

function Starburst({ tier }: { tier: number }) {
  const rays = 18;
  const r = 240;
  const paths = Array.from({ length: rays }, (_, i) => {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + Math.PI / rays;
    return `M0 0 L${Math.cos(a0) * r} ${Math.sin(a0) * r} L${Math.cos(a1) * r} ${Math.sin(a1) * r} Z`;
  }).join(' ');
  const size = tier >= 4 ? 620 : tier >= 3 ? 520 : 400;
  return (
    <svg
      className="absolute left-1/2 top-1/2 animate-burst-spin pointer-events-none"
      width={size}
      height={size}
      viewBox="-240 -240 480 480"
      aria-hidden
    >
      <defs>
        <pattern id="burst-dots" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2.2" fill="var(--color-pink)" />
        </pattern>
      </defs>
      <path d={paths} fill="var(--color-pink)" transform="translate(7 7)" opacity="0.9" />
      <path d={paths} fill={tier >= 3 ? 'var(--color-yellow)' : 'url(#burst-dots)'} stroke="var(--color-ink)" strokeWidth="2" />
      <circle r="62" fill="var(--color-yellow)" stroke="var(--color-ink)" strokeWidth="3" />
    </svg>
  );
}

export function OutcomeStamp() {
  const stamp = useShowStore((s) => s.stamp);
  if (!stamp) return null;

  const enter = !stamp.good
    ? 'animate-stamp-bad'
    : stamp.tier >= 4
      ? 'animate-stamp-legend'
      : stamp.tier >= 2
        ? 'animate-stamp-big'
        : 'animate-stamp';
  const px = stamp.good ? STAMP_PX[stamp.tier] : STAMP_PX[0];
  // Never wider than the field (the field wrapper is a size container)
  const fontSize = `min(${px}px, calc((86cqw - 40px) / ${(stamp.headline.length * GLYPH_EM).toFixed(2)}))`;
  const light = stamp.ink.includes('blue');
  const rays = !stamp.settled && stamp.good && stamp.tier >= 2;

  return (
    <>
      {rays && (
        // Rays stay on the field: the scoreboard above is where the payoff lands
        <div key={`rays-${stamp.key}`} className="absolute inset-0 overflow-hidden pointer-events-none z-[9]" aria-hidden>
          <div className="absolute left-1/2 top-[30%]">
            <Starburst tier={stamp.tier} />
          </div>
        </div>
      )}
      <div
        key={stamp.key}
        className={`absolute left-1/2 top-[30%] -translate-x-1/2 -translate-y-1/2 pointer-events-none z-10 ${stamp.settled ? 'transition-opacity duration-300' : ''}`}
        data-testid="game-outcome"
        data-fx-origin
      >
        <div className={stamp.settled ? 'stamp-settled' : enter}>
          <div className={!stamp.settled && stamp.tier >= 4 && stamp.good ? 'animate-legend-throb' : ''}>
            <div
              className="relative px-4 py-2 border-[3px] border-[var(--color-ink)] font-varsity whitespace-nowrap text-center leading-none"
              style={
                {
                  fontSize,
                  background: stamp.ink,
                  color: light ? 'var(--color-paper-light)' : 'var(--color-ink)',
                  boxShadow: `calc(5px + var(--slip-x)) calc(5px + var(--slip-y)) 0 ${stamp.good ? 'var(--color-ink)' : 'var(--color-ink-faint)'}`,
                  textTransform: 'none',
                  opacity: stamp.good ? 1 : 0.92,
                } as CSSProperties
              }
            >
              {stamp.headline}
              {stamp.subline && (
                <span className="block mt-1 font-cond font-extrabold uppercase tracking-wide text-lg leading-tight">{stamp.subline}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function InningBumper() {
  const bumper = useShowStore((s) => s.bumper);
  const ms = useShowStore((s) => s.bumperMs);
  if (!bumper) return null;
  const mark = bumper.opener ? '★' : bumper.stretch ? '♪' : null;
  return (
    <div className="absolute inset-x-0 top-[38%] z-30 pointer-events-none overflow-hidden py-4" data-testid="inning-bumper">
      <div
        className="animate-bumper mx-[-8%] bg-[var(--color-ink)] text-[var(--color-paper-light)] py-4 px-10 text-center border-y-[3px] border-[var(--color-yellow)]"
        style={
          {
            '--bumper-ms': `${ms}ms`,
            boxShadow: '0 8px 0 var(--color-pink)',
          } as CSSProperties
        }
      >
        {bumper.kicker && (
          <p className="mb-1.5 font-cond font-extrabold uppercase tracking-[0.2em] text-sm text-[var(--color-pink)]" data-testid="bumper-kicker">
            {bumper.kicker}
          </p>
        )}
        <p className={`font-varsity text-[var(--color-yellow)] ${bumper.opener ? 'text-4xl' : 'text-3xl'}`} style={{ textTransform: 'none' }}>
          {mark && <span aria-hidden>{mark} </span>}
          {bumper.title}
          {mark && <span aria-hidden> {mark}</span>}
        </p>
        <p className="mt-1 font-cond font-extrabold uppercase tracking-[0.12em] text-lg text-balance">{bumper.sub}</p>
      </div>
    </div>
  );
}

/** GAME-FEEL §4: what's at stake, shown before the roll */
export function TensionBanner({ viewerBatting }: { viewerBatting: boolean }) {
  const display = useShowStore((s) => s.display);
  const phase = useShowStore((s) => s.phase);
  const mode = useSoundSettings((s) => s.mode);
  const tension = tensionFor(display);
  const show = phase === 'idle' && tension.level >= 1 && tension.label;

  // Heartbeat while you stand at the plate with everything on the line
  useEffect(() => {
    if (!show || tension.level < 3 || !viewerBatting || mode === 'off') return;
    audio.play('heartbeat', { gain: 0.8 });
    const beat = setInterval(() => audio.play('heartbeat', { gain: 0.8 }), 1250);
    return () => clearInterval(beat);
  }, [show, tension.level, viewerBatting, mode]);

  if (!show) return null;
  const bg = tension.level >= 3 ? 'var(--color-pink)' : tension.level === 2 ? 'var(--color-yellow)' : 'var(--color-paper-light)';
  return (
    <div className="absolute left-1/2 top-2 -translate-x-1/2 z-10 pointer-events-none animate-rise" data-testid="tension-banner">
      <div
        className={`flex items-center gap-2 px-3 py-1 border-[2.5px] border-[var(--color-ink)] font-cond font-extrabold uppercase whitespace-nowrap ${tension.level >= 3 ? 'animate-tension' : ''}`}
        style={{ background: bg, boxShadow: '3px 3px 0 var(--color-ink)' }}
      >
        <span className="text-sm tracking-wide">{tension.label}</span>
        {tension.level >= 2 && (
          <span className="text-xs px-1.5 bg-[var(--color-ink)] text-[var(--color-yellow)] tabular">
            {viewerBatting ? `Up to +${tension.atStake}` : `${tension.atStake} could score`}
          </span>
        )}
      </div>
    </div>
  );
}

/** The crowd noise meter: always moving, never a lie about the odds (GAME-FEEL H4) */
export function CrowdMeter() {
  const hype = useShowStore((s) => s.hype);
  const segments = 12;
  const lit = Math.round((hype / 100) * segments);
  const full = hype >= 100;
  return (
    <div className="mt-3 flex items-center gap-2" aria-label={`Crowd noise ${hype} of 100`} data-testid="crowd-meter">
      <span
        className={`font-cond font-extrabold uppercase text-xs tracking-[0.15em] w-20 ${full ? 'text-[var(--color-pink-deep)] animate-meter-blink' : 'text-[var(--color-ink-soft)]'}`}
      >
        {full ? 'On its feet!' : 'Crowd'}
      </span>
      <div className="flex-1 flex gap-[3px]">
        {Array.from({ length: segments }, (_, i) => (
          <span
            key={i}
            className="h-3 flex-1 border-2 border-[var(--color-ink)] transition-colors duration-300"
            style={{
              background:
                i < lit
                  ? i >= segments - 3
                    ? 'var(--color-pink)'
                    : i >= segments - 6
                      ? 'var(--color-yellow)'
                      : 'var(--color-green)'
                  : 'transparent',
            }}
          />
        ))}
      </div>
    </div>
  );
}

const MODE_LABEL = {
  all: 'Sound and announcer on',
  sfx: 'Sound on, announcer off',
  off: 'Sound off',
} as const;

export function SoundToggle() {
  const mode = useSoundSettings((s) => s.mode);
  const cycle = useSoundSettings((s) => s.cycle);
  return (
    <button
      type="button"
      onClick={() => {
        audio.unlock();
        cycle();
        audio.play('ui.tap');
      }}
      aria-label={`${MODE_LABEL[mode]}. Tap to change.`}
      title={MODE_LABEL[mode]}
      className="h-11 w-11 grid place-items-center relative"
      data-testid="sound-toggle"
    >
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="square">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="var(--color-yellow)" stroke="var(--color-ink)" />
        {mode !== 'off' && <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />}
        {mode !== 'off' && <path d="M18.5 7a7 7 0 0 1 0 10" />}
        {mode === 'off' && <path d="M16 9l5 6M21 9l-5 6" stroke="var(--color-red)" />}
      </svg>
      {mode === 'all' && (
        <span className="absolute bottom-0.5 right-0 font-cond font-extrabold text-[10px] leading-none px-0.5 bg-[var(--color-pink)] border border-[var(--color-ink)]">
          PA
        </span>
      )}
    </button>
  );
}
