/**
 * Full-screen effects: printed confetti and fireworks on a canvas, the ink
 * flood, and run tokens flying from home plate to the scoreboard
 * (GAME-FEEL §1 beat 5, §9).
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useShowStore, type RunToken } from '../../fx/showStore';

const INKS = ['#ff48b0', '#ffe800', '#0078bf', '#00a95c', '#ff6c2f', '#fbf7ee'];
const INK = '#1e1b18';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  life: number;
  max: number;
  kind: 'chip' | 'dot' | 'spark';
  gravity: number;
  drag: number;
}

function originPoint(): { x: number; y: number } {
  const el = document.querySelector('[data-fx-origin]') ?? document.querySelector('[data-fx-field]');
  if (!el) return { x: window.innerWidth / 2, y: window.innerHeight * 0.35 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function fieldPoint(x: number, y: number): { x: number; y: number } | null {
  const svg = document.querySelector('[data-fx-field]');
  if (!svg) return null;
  const r = svg.getBoundingClientRect();
  // The Field's viewBox is "0 62 400 376"
  return { x: r.left + (x / 400) * r.width, y: r.top + ((y - 62) / 376) * r.height };
}

function useConfettiCanvas() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const particles = useRef<Particle[]>([]);
  const frame = useRef<number | null>(null);

  function loop() {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== window.innerWidth * dpr || c.height !== window.innerHeight * dpr) {
      c.width = window.innerWidth * dpr;
      c.height = window.innerHeight * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const alive: Particle[] = [];
    for (const p of particles.current) {
      p.life += 1;
      if (p.life > p.max || p.y > window.innerHeight + 40) continue;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      const fade = p.life > p.max * 0.75 ? 1 - (p.life - p.max * 0.75) / (p.max * 0.25) : 1;
      ctx.globalAlpha = Math.max(0, fade);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'chip') {
        // Flip as it tumbles: width follows the cosine of its spin
        const w = p.w * Math.abs(Math.cos(p.rot * 1.7));
        ctx.fillStyle = INK;
        ctx.fillRect(-w / 2 + 1.5, -p.h / 2 + 1.5, w, p.h);
        ctx.fillStyle = p.color;
        ctx.fillRect(-w / 2, -p.h / 2, w, p.h);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-w / 2, -p.h / 2, w, p.h);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        if (p.kind === 'dot') {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
      ctx.restore();
      alive.push(p);
    }
    ctx.globalAlpha = 1;
    particles.current = alive;
    frame.current = alive.length ? requestAnimationFrame(loop) : null;
  }

  function kick() {
    if (frame.current === null) frame.current = requestAnimationFrame(loop);
  }

  function confetti(count: number, tier: number) {
    if (!count) return;
    const o = originPoint();
    const power = 7 + tier * 2.2;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25;
      const speed = power * (0.45 + Math.random() * 0.75);
      particles.current.push({
        x: o.x + (Math.random() - 0.5) * 40,
        y: o.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        w: Math.random() < 0.7 ? 7 + Math.random() * 5 : 6,
        h: 10 + Math.random() * 6,
        color: INKS[Math.floor(Math.random() * INKS.length)],
        life: 0,
        max: 110 + Math.random() * 60,
        kind: Math.random() < 0.72 ? 'chip' : 'dot',
        gravity: 0.24,
        drag: 0.985,
      });
    }
    // Legendary: it rains confetti across the whole page too
    if (tier >= 4) {
      for (let i = 0; i < count * 0.6; i++) {
        particles.current.push({
          x: Math.random() * window.innerWidth,
          y: -20 - Math.random() * 300,
          vx: (Math.random() - 0.5) * 2,
          vy: 2 + Math.random() * 3,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          w: 8 + Math.random() * 4,
          h: 11 + Math.random() * 5,
          color: INKS[Math.floor(Math.random() * INKS.length)],
          life: 0,
          max: 200,
          kind: 'chip',
          gravity: 0.08,
          drag: 0.995,
        });
      }
    }
    kick();
  }

  function fireworks(shots: number) {
    const field = fieldPoint(200, 120);
    const cx = field?.x ?? window.innerWidth / 2;
    const cy = field?.y ?? window.innerHeight * 0.25;
    for (let s = 0; s < shots; s++) {
      setTimeout(() => {
        const x = cx + (Math.random() - 0.5) * Math.min(window.innerWidth, 420);
        const y = cy + (Math.random() - 0.5) * 120 - 30;
        const color = INKS[Math.floor(Math.random() * 4)];
        const n = 34;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const speed = 3.2 + Math.random() * 0.6;
          particles.current.push({
            x,
            y,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            rot: 0,
            vr: 0,
            w: 5,
            h: 5,
            color,
            life: 0,
            max: 55 + Math.random() * 15,
            kind: 'spark',
            gravity: 0.05,
            drag: 0.955,
          });
        }
        kick();
      }, s * 280);
    }
  }

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  return { canvas, confetti, fireworks };
}

function Token({ token }: { token: RunToken }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const from = fieldPoint(200, 350);
    const cell = document.querySelector(`[data-runs-cell="${token.side}"]`);
    if (!from || !cell) return;
    const r = cell.getBoundingClientRect();
    const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const mid = { x: (from.x + to.x) / 2 + (to.x > from.x ? 60 : -60), y: Math.min(from.y, to.y) - 40 };
    node.animate(
      [
        { transform: `translate(${from.x}px, ${from.y}px) translate(-50%, -50%) scale(0.4)`, opacity: 0 },
        { transform: `translate(${from.x}px, ${from.y - 30}px) translate(-50%, -50%) scale(1.4)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${mid.x}px, ${mid.y}px) translate(-50%, -50%) scale(1.1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${to.x}px, ${to.y}px) translate(-50%, -50%) scale(0.6)`, opacity: 0.9 },
      ],
      { duration: 450, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'both' }
    );
  }, [token]);
  return (
    <div
      ref={el}
      className="fixed left-0 top-0 grid place-items-center h-9 w-9 rounded-full border-[3px] border-[var(--color-ink)] font-varsity text-sm"
      style={{
        background: token.good ? 'var(--color-pink)' : 'var(--color-paper-dark)',
        boxShadow: '2px 2px 0 var(--color-ink)',
        opacity: 0,
      }}
    >
      +1
    </div>
  );
}

export function FxOverlay() {
  const burst = useShowStore((s) => s.burst);
  const tokens = useShowStore((s) => s.tokens);
  const { canvas, confetti, fireworks } = useConfettiCanvas();

  useEffect(() => {
    if (!burst) return;
    confetti(burst.confetti, burst.tier);
    if (burst.fireworks) fireworks(burst.tier >= 4 ? 7 : 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per burst
  }, [burst?.key]);

  return (
    <div className="pointer-events-none fixed inset-0 z-50" aria-hidden>
      <canvas ref={canvas} className="absolute inset-0 w-full h-full" />
      {burst?.flash && <div key={burst.key} className="absolute inset-0 animate-ink-flood" style={{ background: burst.flash }} />}
      {tokens.map((token) => (
        <Token key={token.id} token={token} />
      ))}
    </div>
  );
}
