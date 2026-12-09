/**
 * The play on the field, drawn inside the Field SVG: the pitch, the ball in
 * flight (with its shadow and, for big flies, a trail), the catch, the throw,
 * and every runner taking the bases. Timed from the show's beats.
 */

import { useLayoutEffect, useRef } from 'react';
import { runnerPath } from '../../fx/bases';
import { prefersReducedMotion } from '../../fx/settings';
import type { Point, Show } from '../../fx/types';

const MOUND: Point = { x: 200, y: 279 };
const PLATE: Point = { x: 200, y: 343 };
const HOME: Point = { x: 200, y: 350 };

interface Key {
  t: number;
  x: number;
  y: number;
  s: number;
  o: number;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/** Sample a ball's whole life as one keyframe timeline, in field units */
function ballTimeline(show: Show): { keys: Key[]; shadow: Key[] } {
  const { ball, beats } = show;
  const keys: Key[] = [];
  const shadow: Key[] = [];
  if (!ball) return { keys, shadow };
  const push = (k: Key, ground = false) => {
    keys.push(k);
    shadow.push({ ...k, y: ground ? k.y : k.y, s: 1, o: ground ? 0.3 : 0 });
  };

  if (ball.kind === 'pitch') {
    push({ t: 0, x: MOUND.x, y: MOUND.y, s: 0.8, o: 1 });
    push({ t: beats.contactAt, x: ball.to.x, y: ball.to.y, s: 1, o: 1 });
    push({ t: beats.contactAt + 180, x: ball.to.x, y: ball.to.y, s: 1, o: 1 });
    push({ t: beats.contactAt + 320, x: ball.to.x, y: ball.to.y, s: 0.6, o: 0 });
    return { keys, shadow };
  }

  // The pitch comes in
  push({ t: 0, x: MOUND.x, y: MOUND.y, s: 0.8, o: 1 });
  push({ t: beats.pitchMs, x: PLATE.x, y: PLATE.y, s: 1, o: 1 });

  // ...and goes out
  const from = HOME;
  const flight = beats.landAt - beats.contactAt;
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const lift = ball.arc * 4 * u * (1 - u);
    const hop = ball.kind === 'grounder' ? 5 * Math.abs(Math.sin(u * Math.PI * 3)) : 0;
    const x = lerp(from.x, ball.to.x, u);
    const groundY = lerp(from.y, ball.to.y, u);
    const s = 1 + (ball.kind === 'fly' || ball.kind === 'homer' ? (ball.arc / 100) * 0.85 * 4 * u * (1 - u) : 0);
    keys.push({ t: beats.contactAt + flight * u, x, y: groundY - lift - hop, s, o: 1 });
    shadow.push({ t: beats.contactAt + flight * u, x, y: groundY, s: Math.max(0.4, 1 - lift / 260), o: lift > 4 ? 0.28 : 0 });
  }

  const landAt = beats.landAt;
  if (ball.then?.kind === 'gone') {
    const end = landAt + ball.then.durationMs;
    keys.push({ t: end, x: ball.then.to.x, y: ball.then.to.y - 40, s: 0.5, o: 0 });
    shadow.push({ t: end, x: ball.then.to.x, y: ball.then.to.y, s: 0.4, o: 0 });
  } else if (ball.then?.kind === 'throw' && beats.throwArrive) {
    const hold = Math.min(90, (beats.throwArrive - landAt) * 0.3);
    keys.push({ t: landAt + hold, x: ball.to.x, y: ball.to.y, s: 1, o: 1 });
    const steps2 = 6;
    for (let i = 1; i <= steps2; i++) {
      const u = i / steps2;
      const lift = 10 * 4 * u * (1 - u);
      keys.push({
        t: landAt + hold + (beats.throwArrive - landAt - hold) * u,
        x: lerp(ball.to.x, ball.then.to.x, u),
        y: lerp(ball.to.y, ball.then.to.y, u) - lift,
        s: 1,
        o: 1,
      });
    }
    keys.push({ t: beats.throwArrive + 260, x: ball.then.to.x, y: ball.then.to.y, s: 0.7, o: 0 });
    shadow.push({ t: landAt + 1, x: ball.to.x, y: ball.to.y, s: 1, o: 0 });
  } else if (ball.caught) {
    keys.push({ t: landAt + 200, x: ball.to.x, y: ball.to.y, s: 1, o: 1 });
    keys.push({ t: landAt + 380, x: ball.to.x, y: ball.to.y, s: 0.6, o: 0 });
    shadow.push({ t: landAt + 1, x: ball.to.x, y: ball.to.y, s: 1, o: 0 });
  } else {
    // A hit keeps rolling
    const roll = { x: lerp(HOME.x, ball.to.x, 1.12), y: lerp(HOME.y, ball.to.y, 1.12) };
    keys.push({ t: landAt + 420, x: roll.x, y: roll.y, s: 1, o: 1 });
    keys.push({ t: landAt + 650, x: roll.x, y: roll.y, s: 0.8, o: 0 });
    shadow.push({ t: landAt + 1, x: ball.to.x, y: ball.to.y, s: 1, o: 0 });
  }
  return { keys, shadow };
}

function toFrames(keys: Key[]): { frames: Keyframe[]; duration: number } {
  const duration = Math.max(1, keys[keys.length - 1].t);
  let last = 0;
  const frames = keys.map((k) => {
    const offset = Math.min(1, Math.max(last, k.t / duration));
    last = offset;
    return { offset, transform: `translate(${k.x}px, ${k.y}px) scale(${k.s})`, opacity: k.o };
  });
  return { frames, duration };
}

function ring(el: SVGElement | null, at: Point, delay: number, color: string) {
  if (!el) return;
  el.animate(
    [
      { transform: `translate(${at.x}px, ${at.y}px) scale(0.3)`, opacity: 0.95 },
      { transform: `translate(${at.x}px, ${at.y}px) scale(2.4)`, opacity: 0 },
    ],
    { duration: 380, delay, easing: 'ease-out', fill: 'both' }
  );
  el.setAttribute('stroke', color);
}

export function FieldFx({ show, runnerColor }: { show: Show; runnerColor: string }) {
  const ballRef = useRef<SVGGElement>(null);
  const shadowRef = useRef<SVGEllipseElement>(null);
  const trailRefs = useRef<(SVGCircleElement | null)[]>([]);
  const ringRef = useRef<SVGCircleElement>(null);
  const ring2Ref = useRef<SVGCircleElement>(null);
  const runnerRefs = useRef<(SVGGElement | null)[]>([]);
  const reduced = prefersReducedMotion();

  useLayoutEffect(() => {
    if (reduced) return;
    const animations: Animation[] = [];
    const { keys, shadow } = ballTimeline(show);
    if (keys.length > 1 && ballRef.current) {
      const { frames, duration } = toFrames(keys);
      animations.push(ballRef.current.animate(frames, { duration, fill: 'both', easing: 'linear' }));
      const long = show.ball?.kind === 'fly' || show.ball?.kind === 'homer' || show.ball?.kind === 'liner';
      trailRefs.current.forEach((el, i) => {
        if (!el || !long) return;
        const trail = frames.map((f) => ({ ...f, opacity: Number(f.opacity) * (0.5 - i * 0.14) }));
        animations.push(el.animate(trail, { duration, delay: show.beats.contactAt > 0 ? 28 * (i + 1) : 0, fill: 'both', easing: 'linear' }));
      });
      if (shadowRef.current) {
        const s = toFrames(shadow);
        animations.push(shadowRef.current.animate(s.frames, { duration: s.duration, fill: 'both', easing: 'linear' }));
      }
    }

    const ball = show.ball;
    if (ball) {
      if (ball.kind === 'pitch') ring(ringRef.current, ball.to, show.beats.contactAt, 'var(--color-paper-light)');
      else if (ball.caught && ball.then?.kind !== 'throw') ring(ringRef.current, ball.to, show.beats.landAt, 'var(--color-paper-light)');
      else if (ball.then?.kind === 'throw' && show.beats.throwArrive) {
        ring(ringRef.current, ball.to, show.beats.landAt, 'var(--color-paper-light)');
        ring(ring2Ref.current, ball.then.to, show.beats.throwArrive, 'var(--color-paper-light)');
      } else if (ball.kind !== 'homer') ring(ringRef.current, ball.to, show.beats.landAt, 'var(--color-yellow)');
      // Contact: a ring off the bat
      if (ball.kind !== 'pitch') ring(ring2Ref.current, HOME, show.beats.contactAt, 'var(--color-yellow)');
    }

    // Runners
    show.runners.forEach((move, i) => {
      const el = runnerRefs.current[i];
      if (!el) return;
      const path = runnerPath(move);
      const legs = path.length - 1;
      const start = show.beats.runnersAt;
      const total = legs * show.beats.legMs;
      const scored = move.to === 4;
      const end = start + total + (scored ? 260 : 0);
      const frames: Keyframe[] = [
        { offset: 0, transform: `translate(${path[0].x}px, ${path[0].y - 16}px) scale(${move.from === 0 ? 0 : 1})`, opacity: move.from === 0 ? 0 : 1 },
        { offset: start / end, transform: `translate(${path[0].x}px, ${path[0].y - 16}px) scale(1)`, opacity: 1 },
      ];
      path.slice(1).forEach((p, leg) => {
        frames.push({ offset: (start + (leg + 1) * show.beats.legMs) / end, transform: `translate(${p.x}px, ${p.y - 16}px) scale(1)`, opacity: 1 });
      });
      if (scored) {
        const home = path[path.length - 1];
        frames.push({ offset: 1, transform: `translate(${home.x}px, ${home.y - 16}px) scale(1.9)`, opacity: 0 });
      }
      animations.push(el.animate(frames, { duration: end, fill: 'both', easing: 'linear' }));
    });

    return () => animations.forEach((a) => a.cancel());
  }, [show, reduced]);

  if (reduced) return null;

  return (
    <g pointerEvents="none" data-testid="field-fx">
      <ellipse ref={shadowRef} cx={0} cy={0} rx={5} ry={2.5} fill="var(--color-ink)" opacity={0} />
      {show.runners.map((move, i) => (
        <g key={i} ref={(el) => void (runnerRefs.current[i] = el)} style={{ opacity: move.from === 0 ? 0 : 1 }}>
          <circle cx={3} cy={3} r={13} fill="var(--color-ink)" />
          <circle cx={0} cy={0} r={13} fill={runnerColor} stroke="var(--color-ink)" strokeWidth={3} />
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <circle key={i} ref={(el) => void (trailRefs.current[i] = el)} cx={0} cy={0} r={4.5 - i} fill="var(--color-paper-light)" opacity={0} />
      ))}
      <g ref={ballRef} style={{ opacity: 0 }}>
        <circle cx={0} cy={0} r={5.5} fill="var(--color-paper-light)" stroke="var(--color-ink)" strokeWidth={2.5} />
        <path d="M-2.5 -4 Q0 0 -2.5 4 M2.5 -4 Q0 0 2.5 4" stroke="var(--color-red)" strokeWidth={1} fill="none" />
      </g>
      <circle ref={ringRef} cx={0} cy={0} r={9} fill="none" strokeWidth={3} opacity={0} />
      <circle ref={ring2Ref} cx={0} cy={0} r={9} fill="none" strokeWidth={3} opacity={0} />
    </g>
  );
}
