// Canvas 2D stand-in for devices without WebGL2. Same contract as engine.js,
// far plainer: a painted cover that the finger erases.

const LOOK = {
  steam: ['#e9e6df', '#bfc3c6'],
  frost: ['#f4fbff', '#a9c6e2'],
  scratch: ['#d9dadd', '#8f9299'],
  candle: ['#efe2bd', '#cdb886'],
};

export function createFallback(o) {
  const { canvas, effect, letter } = o;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const hold = effect.name === 'candle';
  let W = 1, H = 1, touched = false, finishing = false, timer = 0, raf = 0;
  const pointers = new Map();
  const probe = document.createElement('canvas');
  probe.width = probe.height = 32;
  const pg = probe.getContext('2d', { willReadFrequently: true });
  let region = { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 };

  function paint() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [a, b] = LOOK[effect.name];
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, a); grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`;
      g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    if (effect.name === 'scratch') {
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${Math.min(W * 0.95, H * 0.6)}px system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
      g.fillText(letter, W / 2, H * 0.53);
    }
    g.globalCompositeOperation = 'destination-out';
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = 58;
  }
  paint();
  requestAnimationFrame(() => o.onReady?.());

  const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function warm(p, amount) {
    const grad = g.createRadialGradient(p.x, p.y - 50, 0, p.x, p.y - 50, 80);
    grad.addColorStop(0, `rgba(0,0,0,${amount})`); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(p.x - 90, p.y - 140, 180, 180);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (finishing) return;
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, at(e));
    if (!touched) { touched = true; o.onFirstTouch?.(); }
    o.onTouch?.();
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || finishing) return;
    const p = at(e);
    if (!hold) { g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(p.x, p.y); g.stroke(); }
    pointers.set(e.pointerId, p);
  });
  const up = (e) => pointers.delete(e.pointerId);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function loop() {
    raf = requestAnimationFrame(loop);
    if (hold && !finishing) for (const p of pointers.values()) warm(p, 0.07);
  }
  loop();

  function cleared() {
    pg.clearRect(0, 0, 32, 32);
    pg.drawImage(canvas, 0, 0, 32, 32);
    const d = pg.getImageData(0, 0, 32, 32).data;
    let hit = 0, total = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const u = (x + 0.5) / 32, v = (y + 0.5) / 32;
      if (u < region.x0 || u > region.x1 || v < region.y0 || v > region.y1) continue;
      total++;
      if (d[(y * 32 + x) * 4 + 3] < 128) hit++;
    }
    return total ? hit / total : 0;
  }
  // Progress is only reported; the cover never leaves by itself.
  timer = setInterval(() => { if (!finishing) o.onProgress?.(cleared()); }, 300);

  function finishNow() {
    if (finishing) return;
    finishing = true;
    o.onFinishStart?.();
    canvas.style.transition = 'opacity .7s ease';
    canvas.style.opacity = '0';
    setTimeout(() => o.onDone?.(), 720);
  }

  return {
    finishNow,
    isDown: () => pointers.size > 0,
    setRegion(r) { region = r; },
    resize() { if (!touched) paint(); },
    reset() {
      if (finishing) return false;
      pointers.clear();
      touched = false;
      paint();
      return true;
    },
    dispose() { clearInterval(timer); cancelAnimationFrame(raf); },
  };
}
