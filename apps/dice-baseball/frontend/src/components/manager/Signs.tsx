/**
 * Flash the signs: the third-base coach runs through a sequence; repeat it.
 * No mistakes is perfect, one is good.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Grade, Moment } from '../../types';
import { audio } from '../../fx/audio/engine';
import { buzz } from '../../fx/haptics';
import { seeded } from './rng';

/** One note per sign, so the sequence can be heard as well as seen */
const SIGN_PITCH = [0, 4, 7, 12];

const SIGNS = [
  { name: 'Cap', ink: 'var(--color-pink)', glyph: 'M10 30 Q10 12 26 12 Q42 12 42 30 L50 30 L50 36 L10 36 Z' },
  { name: 'Ear', ink: 'var(--color-yellow)', glyph: 'M26 8 Q42 8 42 24 Q42 34 34 38 Q32 46 24 46 Q18 46 18 40 Q24 40 24 34 Q14 30 14 22 Q14 8 26 8 Z' },
  { name: 'Belt', ink: 'var(--color-green)', glyph: 'M6 20 H46 V34 H6 Z M20 16 H32 V38 H20 Z' },
  { name: 'Arm', ink: 'var(--color-blue)', glyph: 'M8 40 L22 14 L32 18 L24 34 L44 34 L44 44 L10 44 Z' },
];

type Phase = 'watch' | 'repeat' | 'done';

export function Signs({ moment, onGrade }: { moment: Moment; onGrade: (grade: Grade) => void }) {
  const { sequence, flashMs } = useMemo(() => {
    const random = seeded(moment.seed);
    const length = 3 + Math.floor(moment.level / 2);
    const sequence: number[] = [];
    while (sequence.length < length) {
      const next = Math.floor(random() * SIGNS.length);
      // No sign twice in a row, so each flash reads as a new one
      if (next !== sequence[sequence.length - 1]) sequence.push(next);
    }
    return { sequence, flashMs: 560 - moment.level * 40 + moment.ease * 40 };
  }, [moment]);

  const [phase, setPhase] = useState<Phase>('watch');
  const [lit, setLit] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [marks, setMarks] = useState<boolean[]>([]);
  const [replays, setReplays] = useState(moment.ease >= 2 ? 1 : 0);
  const [showing, setShowing] = useState(0);
  const onGradeRef = useRef(onGrade);
  useEffect(() => {
    onGradeRef.current = onGrade;
  });

  // Show the sequence
  useEffect(() => {
    if (phase !== 'watch') return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    sequence.forEach((sign, i) => {
      timers.push(
        setTimeout(() => {
          setLit(sign);
          audio.play('total.pop', { gain: 0.6, pitch: SIGN_PITCH[sign] });
        }, 500 + i * (flashMs + 180))
      );
      timers.push(setTimeout(() => setLit(null), 500 + i * (flashMs + 180) + flashMs));
    });
    timers.push(setTimeout(() => setPhase('repeat'), 500 + sequence.length * (flashMs + 180)));
    return () => timers.forEach(clearTimeout);
  }, [phase, sequence, flashMs, showing]);

  function press(sign: number) {
    if (phase !== 'repeat') return;
    const right = sequence[step] === sign;
    buzz(right ? 10 : [30, 40, 30]);
    if (right) audio.play('total.pop', { gain: 0.6, pitch: SIGN_PITCH[sign] });
    else audio.play('bat.tock', { gain: 0.7 });
    const nextMarks = [...marks, right];
    setMarks(nextMarks);
    setLit(sign);
    setTimeout(() => setLit(null), 160);
    if (step + 1 >= sequence.length) {
      setPhase('done');
      const mistakes = nextMarks.filter((mark) => !mark).length;
      onGradeRef.current(mistakes === 0 ? 'perfect' : mistakes === 1 ? 'good' : 'miss');
    } else {
      setStep(step + 1);
    }
  }

  function replay() {
    setReplays(0);
    setStep(0);
    setMarks([]);
    setShowing((n) => n + 1);
    setPhase('watch');
  }

  return (
    <div data-testid="moment-signs" data-phase={phase} data-sequence={sequence.join('')}>
      <div className="flex items-center justify-between font-cond font-extrabold uppercase text-sm">
        <span className={phase === 'watch' ? 'text-[var(--color-pink-deep)]' : 'text-[var(--color-ink-soft)]'}>
          {phase === 'watch' ? 'Watch the coach…' : 'Now give them back'}
        </span>
        <span className="flex gap-1.5" aria-label={`${marks.length} of ${sequence.length} signs given`}>
          {sequence.map((_, i) => (
            <span
              key={i}
              className={`h-3.5 w-3.5 rounded-full border-2 border-[var(--color-ink)] ${
                marks[i] === undefined ? '' : marks[i] ? 'bg-[var(--color-green)]' : 'bg-[var(--color-red)]'
              }`}
            />
          ))}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {SIGNS.map((sign, i) => {
          const on = lit === i;
          return (
            <button
              key={sign.name}
              type="button"
              disabled={phase !== 'repeat'}
              onPointerDown={() => press(i)}
              data-testid={`sign-${i}`}
              className="relative h-24 border-[3px] border-[var(--color-ink)] flex items-center justify-center gap-2 transition-transform duration-75 touch-none"
              style={{
                background: on ? sign.ink : 'var(--color-paper-light)',
                boxShadow: on ? '1px 1px 0 var(--color-ink)' : `5px 5px 0 ${sign.ink}`,
                transform: on ? 'translate(4px, 4px)' : undefined,
              }}
            >
              <svg viewBox="0 0 56 52" className="h-12 w-12" aria-hidden>
                <path d={sign.glyph} fill={on ? 'var(--color-paper-light)' : sign.ink} stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" />
              </svg>
              <span className="font-varsity text-xl" style={{ textTransform: 'none' }}>
                {sign.name}
              </span>
            </button>
          );
        })}
      </div>
      {replays > 0 && phase === 'repeat' && step === 0 && (
        <button
          type="button"
          onClick={replay}
          className="mt-3 font-cond font-extrabold uppercase text-sm underline decoration-2 underline-offset-4 decoration-[var(--color-blue)]"
        >
          Scout&rsquo;s tip: show me again
        </button>
      )}
    </div>
  );
}
