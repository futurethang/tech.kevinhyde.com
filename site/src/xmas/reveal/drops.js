// Water that beads up and runs down glass. Shared by the steamy and frosted
// windows; the engine draws ctx.drops into their own target every frame.

const rnd = (a, b) => a + Math.random() * (b - a);

/** A bead of water. Runners grow until they are heavy enough to let go. */
export function bead(ctx, x, y, runner) {
  if (ctx.drops.length > 640) {
    const i = ctx.drops.findIndex((d) => !d.run);
    ctx.drops.splice(i < 0 ? 0 : i, 1);
  }
  const d = {
    x, y, r: rnd(1.1, 2.6), grow: rnd(0.5, 1.6), run: false, v: 0, phase: rnd(0, 6), sinceTrail: 0, stretch: 0,
    rmax: runner ? rnd(4.2, 7.5) : Infinity, cap: rnd(2.2, 3.8), life: rnd(8, 18), age: 0,
  };
  ctx.drops.push(d);
  return d;
}

/** Beads pushed up along both edges of a stroke from a to b. */
export function beadStroke(ctx, a, b, dist, radius, runners = 0.4) {
  const n = Math.min(3, Math.floor(dist / 24 + Math.random() * 0.8));
  const nx = -(b.y - a.y) / (dist || 1), ny = (b.x - a.x) / (dist || 1);
  for (let i = 0; i < n; i++) {
    const t = Math.random(), side = Math.random() < 0.5 ? -1 : 1, off = radius * rnd(0.8, 1.08) * side;
    bead(ctx, a.x + (b.x - a.x) * t + nx * off, a.y + (b.y - a.y) * t + ny * off, Math.random() < runners);
  }
}

/**
 * @param {number} carve  how strongly a running drop clears the cover under it
 */
export function updateDrops(ctx, dt, carve) {
  for (let i = ctx.drops.length - 1; i >= 0; i--) {
    const d = ctx.drops[i];
    d.age += dt;
    if (!d.run) {
      if (d.trail) {                         // residue left behind a running drop
        d.r -= dt * d.shrink;
        if (d.r < 0.4) ctx.drops.splice(i, 1);
        continue;
      }
      d.r = Math.min(d.r + d.grow * dt, d.rmax === Infinity ? d.cap : 99);
      if (d.r >= d.rmax) d.run = true;       // heavy enough: let go
      else if (d.rmax === Infinity && d.age > d.life) { d.r -= dt * 1.2; d.cap = d.r; if (d.r < 0.5) ctx.drops.splice(i, 1); }
      continue;
    }
    // Running: stick-slip down the glass with a little wander.
    const target = (36 + d.r * 26) * (0.35 + 0.65 * Math.abs(Math.sin(d.age * 2.1 + d.phase)));
    d.v += (target - d.v) * Math.min(1, dt * 5);
    const px = d.x, py = d.y;
    d.y += d.v * dt;
    d.x += Math.sin(d.age * 3.3 + d.phase) * d.v * 0.1 * dt;
    d.stretch = Math.min(0.7, d.v / 260);
    d.sinceTrail += d.v * dt;
    ctx.stamp(px, py, d.x, d.y, d.r * 0.6, carve);
    if (d.sinceTrail > 6) {
      d.sinceTrail = 0;
      d.r -= 0.07;
      ctx.drops.push({ x: px + rnd(-0.8, 0.8), y: py, r: rnd(0.7, d.r * 0.5), trail: true, shrink: rnd(0.25, 0.7), run: false, age: 0, stretch: 0 });
    }
    if (d.y > ctx.H + 12 || d.r < 1.7) ctx.drops.splice(i, 1);
  }
}
