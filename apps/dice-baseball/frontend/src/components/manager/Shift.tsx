/**
 * Set the defence: the scouting report flashes where this hitter puts the
 * ball. Shade the part of the outfield that gets the most of it.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Grade, Moment } from '../../types';
import { audio } from '../../fx/audio/engine';
import { seeded, shuffled } from './rng';

const HOME = { x: 200, y: 250 };
const RADIUS = 215;
/** Foul line to foul line, in degrees from straight up. */
const SPREAD = 45;

// Balls in play per zone, most to least: the gap narrows as the level rises
const COUNTS: Record<number, number[][]> = {
  3: [[8, 3, 2], [8, 4, 2], [7, 4, 3], [7, 5, 3], [6, 5, 4]],
  4: [[8, 4, 2, 1], [8, 4, 3, 2], [7, 5, 3, 2], [7, 5, 4, 3], [6, 5, 4, 3]],
};
const NAMES: Record<number, string[]> = {
  3: ['Left', 'Centre', 'Right'],
  4: ['Left line', 'Left-centre', 'Right-centre', 'Right line'],
};

function point(angleDeg: number, radius: number) {
  const angle = (angleDeg * Math.PI) / 180;
  return { x: HOME.x + Math.sin(angle) * radius, y: HOME.y - Math.cos(angle) * radius };
}

function wedge(from: number, to: number, radius = RADIUS): string {
  const a = point(from, radius);
  const b = point(to, radius);
  return `M${HOME.x} ${HOME.y} L${a.x} ${a.y} A${radius} ${radius} 0 0 1 ${b.x} ${b.y} Z`;
}

export function Shift({ moment, onGrade }: { moment: Moment; onGrade: (grade: Grade) => void }) {
  const { zones, dots, showMs } = useMemo(() => {
    const random = seeded(moment.seed);
    const zoneCount = moment.level >= 3 ? 4 : 3;
    const counts = shuffled(COUNTS[zoneCount][Math.min(4, moment.level - 1)], random);
    const width = (SPREAD * 2) / zoneCount;
    const zones = counts.map((count, i) => ({
      from: -SPREAD + i * width,
      to: -SPREAD + (i + 1) * width,
      count,
      name: NAMES[zoneCount][i],
    }));
    const dots = zones.flatMap((zone) =>
      Array.from({ length: zone.count }, () =>
        point(zone.from + 3 + random() * (width - 6), 70 + Math.sqrt(random()) * (RADIUS - 90))
      )
    );
    return { zones, dots: shuffled(dots, random), showMs: 1500 - moment.level * 150 + moment.ease * 130 };
  }, [moment]);

  const [phase, setPhase] = useState<'look' | 'pick' | 'done'>('look');
  const [picked, setPicked] = useState<number | null>(null);
  const onGradeRef = useRef(onGrade);
  useEffect(() => {
    onGradeRef.current = onGrade;
  });

  useEffect(() => {
    audio.play('ball.whoosh', { gain: 0.5 });
    const timer = setTimeout(() => setPhase((p) => (p === 'look' ? 'pick' : p)), showMs + 350);
    return () => clearTimeout(timer);
  }, [showMs]);

  const ranked = [...zones].sort((a, b) => b.count - a.count);
  const best = zones.indexOf(ranked[0]);

  function pick(index: number) {
    if (phase !== 'pick') return;
    setPicked(index);
    setPhase('done');
    const place = ranked.indexOf(zones[index]);
    audio.play(place === 0 ? 'mitt.pop' : 'bat.tock', { gain: 0.8 });
    onGradeRef.current(place === 0 ? 'perfect' : place === 1 ? 'good' : 'miss');
  }

  const reveal = phase !== 'pick';

  return (
    <div data-testid="moment-shift" data-phase={phase} data-best={best}>
      <p
        className={`font-cond font-extrabold uppercase text-sm ${
          phase === 'look' ? 'text-[var(--color-pink-deep)]' : 'text-[var(--color-ink-soft)]'
        }`}
      >
        {phase === 'look' ? 'Read the spray chart…' : phase === 'pick' ? 'Where does he hit it most?' : 'The report said…'}
      </p>
      <svg viewBox="0 20 400 240" className="mt-2 w-full h-auto select-none touch-none" role="group" aria-label="Outfield zones">
        <defs>
          <pattern id="shift-grass" width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="3.5" cy="3.5" r="1.3" fill="var(--color-green)" />
          </pattern>
        </defs>
        {zones.map((zone, i) => {
          const chosen = picked === i;
          const right = phase === 'done' && i === best;
          return (
            <path
              key={zone.name}
              d={wedge(zone.from, zone.to)}
              fill={right ? 'var(--color-yellow)' : chosen ? 'var(--color-red)' : 'url(#shift-grass)'}
              stroke="var(--color-ink)"
              strokeWidth="3"
              strokeLinejoin="round"
              onPointerDown={() => pick(i)}
              data-testid={`shift-zone-${i}`}
              role="button"
              aria-label={zone.name}
              style={{ cursor: phase === 'pick' ? 'pointer' : 'default' }}
            />
          );
        })}
        {/* Infield dirt */}
        <path d={wedge(-SPREAD, SPREAD, 58)} fill="var(--color-paper-dark)" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" pointerEvents="none" />
        {reveal &&
          dots.map((dot, i) => (
            <g key={i} className="animate-run-in" style={{ animationDelay: `${phase === 'look' ? i * 22 : 0}ms`, transformOrigin: `${dot.x}px ${dot.y}px`, transformBox: 'fill-box' }} pointerEvents="none">
              <circle cx={dot.x + 2} cy={dot.y + 2} r="6.5" fill="var(--color-ink)" />
              <circle cx={dot.x} cy={dot.y} r="6.5" fill="var(--color-pink)" stroke="var(--color-ink)" strokeWidth="2.5" />
            </g>
          ))}
        {phase === 'pick' &&
          zones.map((zone, i) => {
            const label = point((zone.from + zone.to) / 2, RADIUS * 0.66);
            return (
              <text
                key={zone.name}
                x={label.x}
                y={label.y}
                textAnchor="middle"
                className="font-varsity"
                fontSize="30"
                fill="var(--color-ink)"
                stroke="var(--color-paper-light)"
                strokeWidth="5"
                paintOrder="stroke"
                pointerEvents="none"
              >
                {i + 1}
              </text>
            );
          })}
      </svg>
    </div>
  );
}
