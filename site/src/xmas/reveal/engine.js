// The WebGL2 cover. It owns the canvas, the ping-pong mask, the pointer and
// the frame loop; each effect (steam.js, frost.js, ...) supplies shaders and
// a little behaviour. The clue itself is DOM underneath: this only draws the
// thing in front of it.
import { FULLSCREEN_VS, STAMP_VS, stampFS, SPRITE_VS, SPRITE_FS, DROP_VS, DROP_FS } from './glsl.js';

const GRID = 32; // the mask is sampled down to GRID x GRID to measure progress
const MAX_STAMPS = 256;
const MAX_SPRITES = 1400;
const MAX_DROPS = 700;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(`shader: ${gl.getShaderInfoLog(sh)}`);
  }
  return sh;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
  const locs = new Map();
  return {
    p,
    loc(name) {
      if (!locs.has(name)) locs.set(name, gl.getUniformLocation(p, name));
      return locs.get(name);
    },
  };
}

function target(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fbo, w, h };
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {object} o.effect      one of the effect modules
 * @param {() => {aux:HTMLCanvasElement, photo:HTMLCanvasElement}} o.buildAux  rasterises the clue, team letter and photo
 * @param {{x:number,y:number,r:number,color:string,w:number}[]} [o.lights]  lights behind the glass
 * @param {{bg:string, ink:string}} o.theme
 * @param {() => void} o.onReady      the cover is hiding the clue; safe to show the text
 * @param {() => void} o.onFirstTouch
 * @param {() => void} o.onTouch       every press
 * @param {(cleared:number) => void} o.onProgress  a few times a second
 * @param {() => void} o.onFinishStart  only ever caused by finishNow()
 * @param {() => void} o.onDone       flourish over; remove the canvas
 * @returns {{finishNow():void, dispose():void, resize():void} | null} null if WebGL2 is unavailable
 */
export function createReveal(o) {
  const { canvas, effect } = o;
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;

  let W = 1, H = 1, scale = 1;
  let disposed = false, raf = 0;

  // ------------------------------------------------------------ programs --
  let prog;
  try {
    prog = {
      sim: program(gl, FULLSCREEN_VS, effect.sim),
      display: program(gl, FULLSCREEN_VS, effect.display),
      stamp: program(gl, STAMP_VS, stampFS(effect.stamp.glsl)),
      sprite: program(gl, SPRITE_VS, SPRITE_FS),
      drop: effect.drops ? program(gl, DROP_VS, DROP_FS) : null,
    };
  } catch (err) {
    console.error(err);
    return null;
  }

  // ------------------------------------------------------------ geometry --
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  function instanced(layout, capacity) {
    const stride = layout.reduce((a, b) => a + b, 0);
    const data = new Float32Array(capacity * stride);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    let offset = 0;
    layout.forEach((size, i) => {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(i + 1, 1);
      offset += size;
    });
    gl.bindVertexArray(null);
    return {
      vao, buf, data, stride, capacity, count: 0,
      draw() {
        if (!this.count) return;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, this.count * stride));
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
        gl.bindVertexArray(null);
      },
    };
  }

  const fsVao = gl.createVertexArray();
  gl.bindVertexArray(fsVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const drawFullscreen = () => {
    gl.bindVertexArray(fsVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };

  const stampBatch = instanced([4, 3], MAX_STAMPS);
  const spriteBatch = instanced([4, 4, 3], MAX_SPRITES);
  const dropBatch = effect.drops ? instanced([4], MAX_DROPS) : null;

  // ------------------------------------------------------------- targets --
  let maskA, maskB, dropTarget = null;
  const small = target(gl, GRID, GRID);
  const grid = new Uint8Array(GRID * GRID * 4);
  let gridValid = false;

  const auxTex = gl.createTexture(), photoTex = gl.createTexture();
  function upload(tex, source) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function uploadAux() {
    const { aux, photo } = o.buildAux();
    upload(auxTex, aux);
    upload(photoTex, photo);
  }

  // Lights behind the glass, as the shaders want them (y up).
  const lightPos = new Float32Array(32), lightCol = new Float32Array(24);
  (o.lights || []).slice(0, 8).forEach((l, i) => {
    lightPos.set([l.x, 1 - l.y, l.r, l.w], i * 4);
    lightCol.set(hex(l.color), i * 3);
  });

  function measure() {
    const rect = canvas.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    if (effect.drops) {
      if (dropTarget) { gl.deleteTexture(dropTarget.tex); gl.deleteFramebuffer(dropTarget.fbo); }
      dropTarget = target(gl, canvas.width, canvas.height);
    }
  }

  scale = Math.min(window.devicePixelRatio || 1, 2);
  measure();
  {
    const k = effect.maskMax / Math.max(W, H);
    const mw = Math.max(16, Math.round(W * k)), mh = Math.max(16, Math.round(H * k));
    maskA = target(gl, mw, mh);
    maskB = target(gl, mw, mh);
  }
  uploadAux();

  // ---------------------------------------------------------------- state --
  const bg = hex(o.theme.bg), ink = hex(o.theme.ink);
  const seed = [Math.random() * 97, Math.random() * 97];
  const pointers = new Map();
  const ctx = {
    get W() { return W; },
    get H() { return H; },
    time: 0,
    frame: 0,
    sprites: [],
    drops: [],
    down: false,       // any finger down
    pointer: { x: 0, y: 0 }, // last position, CSS px from the top left
    speed: 0,          // eased px/s
    finishing: false,
    cleared: 0,        // fraction of the clue area uncovered so far
    /** Queue a brush segment for this frame (CSS px from the top left). */
    stamp(ax, ay, bx, by, radius, strength = 1, seed = Math.random()) {
      if (stampBatch.count >= MAX_STAMPS) return;
      const d = stampBatch.data, i = stampBatch.count++ * 7;
      d[i] = ax; d[i + 1] = H - ay; d[i + 2] = bx; d[i + 3] = H - by;
      d[i + 4] = radius; d[i + 5] = strength; d[i + 6] = seed;
    },
    sprite(s) {
      if (ctx.sprites.length >= MAX_SPRITES) ctx.sprites.shift();
      ctx.sprites.push({ vx: 0, vy: 0, vr: 0, rot: 0, g: 0, drag: 0, age: 0, life: 1.5, fade: 0.3, delay: 0, kind: 0, seed: Math.random(), a: 1, ...s });
    },
    /** Latest sampled mask value (0..255) at a point; -1 before the first sample. */
    sample(x, y, channel = 0) {
      if (!gridValid) return -1;
      const gx = Math.min(GRID - 1, Math.max(0, Math.floor((x / W) * GRID)));
      const gy = Math.min(GRID - 1, Math.max(0, Math.floor((1 - y / H) * GRID)));
      return grid[(gy * GRID + gx) * 4 + channel];
    },
    cells: GRID,
  };
  ctx.pointer.x = W / 2;
  ctx.pointer.y = H * 0.8;
  effect.init?.(ctx);

  let hold = 0, finishT = 0, finishOrigin = [W / 2, H / 2];
  let touched = false, ready = false, lastSample = 0, done = false;
  let region = { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 };
  let slowFrames = 0, measured = 0;

  // -------------------------------------------------------------- pointer --
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function onDown(e) {
    if (ctx.finishing) return;
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, { ...p, t: performance.now() });
    ctx.down = true;
    ctx.pointer = p;
    if (!touched) { touched = true; o.onFirstTouch?.(); }
    o.onTouch?.();
    effect.onDown?.(ctx, p);
  }
  function onMove(e) {
    const p = local(e);
    if (e.pointerType === 'mouse' && !pointers.has(e.pointerId)) { if (!ctx.down) ctx.pointer = p; return; }
    const prev = pointers.get(e.pointerId);
    if (!prev || ctx.finishing) return;
    e.preventDefault();
    const now = performance.now();
    const dist = Math.hypot(p.x - prev.x, p.y - prev.y);
    const dt = Math.max(1, now - prev.t) / 1000;
    ctx.speed += (dist / dt - ctx.speed) * 0.35;
    ctx.pointer = p;
    effect.onMove?.(ctx, prev, p, dist);
    pointers.set(e.pointerId, { ...p, t: now });
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    ctx.down = pointers.size > 0;
    effect.onUp?.(ctx);
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); finishNow(true); });

  // ----------------------------------------------------------------- draw --
  function common(p, maskTex) {
    gl.useProgram(p.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, maskTex); gl.uniform1i(p.loc('uMask'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, auxTex); gl.uniform1i(p.loc('uAux'), 1);
    if (dropTarget) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, dropTarget.tex); gl.uniform1i(p.loc('uDrops'), 2); }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, photoTex); gl.uniform1i(p.loc('uPhoto'), 3);
    gl.uniform4fv(p.loc('uLight[0]'), lightPos);
    gl.uniform3fv(p.loc('uLightCol[0]'), lightCol);
    gl.uniform1f(p.loc('uScale'), canvas.width / W);
    gl.uniform2f(p.loc('uSize'), W, H);
    gl.uniform2f(p.loc('uTexel'), 1 / maskA.w, 1 / maskA.h);
    gl.uniform1f(p.loc('uTime'), ctx.time);
    gl.uniform1f(p.loc('uFrame'), ctx.frame);
    gl.uniform1f(p.loc('uFinish'), ctx.finishing ? Math.min(1, finishT / effect.finishSeconds) : 0);
    gl.uniform2f(p.loc('uOrigin'), finishOrigin[0], H - finishOrigin[1]);
    const fp = effect.pointerUniform?.(ctx) || ctx.pointer;
    gl.uniform2f(p.loc('uPointer'), fp.x, H - fp.y);
    gl.uniform1f(p.loc('uHold'), hold);
    gl.uniform2f(p.loc('uSeed'), seed[0], seed[1]);
    gl.uniform3fv(p.loc('uBg'), bg);
    gl.uniform3fv(p.loc('uInk'), ink);
  }

  function sampleMask() {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, maskA.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, small.fbo);
    gl.blitFramebuffer(0, 0, maskA.w, maskA.h, 0, 0, GRID, GRID, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.fbo);
    gl.readPixels(0, 0, GRID, GRID, gl.RGBA, gl.UNSIGNED_BYTE, grid);
    gridValid = true;
    // Fraction cleared, counted over the part of the stage the clue occupies.
    const { channel, threshold } = effect.coverage;
    let hit = 0, total = 0;
    for (let gy = 0; gy < GRID; gy++) {
      const v = 1 - (gy + 0.5) / GRID;
      if (v < region.y0 || v > region.y1) continue;
      for (let gx = 0; gx < GRID; gx++) {
        const u = (gx + 0.5) / GRID;
        if (u < region.x0 || u > region.x1) continue;
        total++;
        if (grid[(gy * GRID + gx) * 4 + channel] >= threshold) hit++;
      }
    }
    return total ? hit / total : 0;
  }

  function startFinish() {
    if (ctx.finishing) return;
    ctx.finishing = true;
    finishT = 0;
    const from = effect.finishOrigin?.(ctx) || ctx.pointer;
    finishOrigin = [from.x, from.y];
    pointers.clear();
    ctx.down = false;
    if (!gridValid) sampleMask();
    effect.onFinish?.(ctx);
    o.onFinishStart?.();
  }

  function finishNow(immediate) {
    if (done) return;
    if (immediate) { done = true; o.onDone?.(); return; }
    startFinish();
  }

  let last = performance.now();
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    ctx.time += dt;

    // Drop the resolution once if this device can't keep up.
    if (measured < 40 && ctx.frame > 5) {
      measured++;
      if (dt > 0.03) slowFrames++;
      if (measured === 40 && slowFrames > 20 && scale > 1) { scale = Math.max(1, scale * 0.6); measure(); }
    }

    hold += ((ctx.down ? 1 : 0) - hold) * Math.min(1, dt * 8);
    if (!ctx.down) ctx.speed *= Math.max(0, 1 - dt * 10);
    else ctx.speed *= Math.max(0, 1 - dt * 4);
    if (ctx.finishing) finishT += dt;

    effect.update?.(ctx, dt);

    // 1. Advance the mask: read one target, write the other, swap.
    gl.disable(gl.BLEND);
    const steps = effect.simSteps ? effect.simSteps(ctx) : 1;
    for (let i = 0; i < steps; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, maskB.fbo);
      gl.viewport(0, 0, maskB.w, maskB.h);
      common(prog.sim, maskA.tex);
      gl.uniform1f(prog.sim.loc('uDt'), dt / steps);
      gl.uniform1f(prog.sim.loc('uFrame'), ctx.frame * 4 + i);
      drawFullscreen();
      [maskA, maskB] = [maskB, maskA];
    }

    // 2. Paint this frame's strokes onto it.
    if (stampBatch.count) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, maskA.fbo);
      gl.viewport(0, 0, maskA.w, maskA.h);
      gl.useProgram(prog.stamp.p);
      gl.uniform2f(prog.stamp.loc('uSize'), W, H);
      gl.enable(gl.BLEND);
      gl.blendEquation(effect.stamp.blend === 'add' ? gl.FUNC_ADD : gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.colorMask(...effect.stamp.channels);
      stampBatch.draw();
      stampBatch.count = 0;
      gl.colorMask(true, true, true, true);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
    }

    // 3. Water drops get their own target (steam only).
    if (dropTarget) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dropTarget.fbo);
      gl.viewport(0, 0, dropTarget.w, dropTarget.h);
      gl.clearColor(0.5, 0.5, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const d = dropBatch.data;
      let n = 0;
      for (const drop of ctx.drops) {
        if (n >= MAX_DROPS) break;
        d[n * 4] = drop.x; d[n * 4 + 1] = H - drop.y; d[n * 4 + 2] = drop.r; d[n * 4 + 3] = drop.stretch || 0;
        n++;
      }
      dropBatch.count = n;
      gl.useProgram(prog.drop.p);
      gl.uniform2f(prog.drop.loc('uSize'), W, H);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      dropBatch.draw();
      gl.disable(gl.BLEND);
    }

    // 4. The cover itself.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    common(prog.display, maskA.tex);
    drawFullscreen();

    // 5. Particles on top.
    if (ctx.sprites.length) {
      const d = spriteBatch.data;
      let n = 0;
      for (let i = ctx.sprites.length - 1; i >= 0; i--) {
        const s = ctx.sprites[i];
        if (s.delay > 0) { s.delay -= dt; continue; }
        s.age += dt;
        s.vy += s.g * dt;
        s.vx *= Math.max(0, 1 - s.drag * dt);
        s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
        if (s.age > s.life || s.y > H + 60) { ctx.sprites.splice(i, 1); continue; }
        const a = s.a * Math.min(1, (s.life - s.age) / s.fade);
        const k = n++ * 11;
        d[k] = s.x; d[k + 1] = H - s.y; d[k + 2] = s.w; d[k + 3] = s.h;
        d[k + 4] = s.color[0]; d[k + 5] = s.color[1]; d[k + 6] = s.color[2]; d[k + 7] = a;
        d[k + 8] = s.rot; d[k + 9] = s.kind; d[k + 10] = s.seed;
      }
      spriteBatch.count = n;
      gl.useProgram(prog.sprite.p);
      gl.uniform2f(prog.sprite.loc('uSize'), W, H);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      spriteBatch.draw();
      gl.disable(gl.BLEND);
    }

    ctx.frame++;

    if (!ready && ctx.time * 1000 >= (effect.introMs || 0) && ctx.frame > 2) { ready = true; o.onReady?.(); }

    // 6. A few times a second, measure how much has been cleared. Nothing
    //    happens by itself when it gets high: the cover only goes where it is rubbed.
    if (!ctx.finishing && ready && now - lastSample > 250) {
      lastSample = now;
      ctx.cleared = sampleMask();
      o.onProgress?.(ctx.cleared);
    }
    if (ctx.finishing && !done && finishT >= effect.finishSeconds) { done = true; o.onDone?.(); }
  }
  raf = requestAnimationFrame(frame);

  return {
    finishNow: () => finishNow(false),
    isDown: () => ctx.down,
    /** Put the cover back as it was when the page opened. */
    reset() {
      if (ctx.finishing || done) return false;
      for (const t of [maskA, maskB]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      pointers.clear();
      stampBatch.count = 0;
      Object.assign(ctx, { time: 0, frame: 0, down: false, speed: 0, cleared: 0 });
      ctx.sprites.length = 0;
      ctx.drops.length = 0;
      ctx.pointer = { x: W / 2, y: H * 0.8 };
      seed[0] = Math.random() * 97; seed[1] = Math.random() * 97;
      hold = 0; touched = false; ready = false; gridValid = false;
      effect.init?.(ctx);
      return true;
    },
    /** The part of the stage (uv, from the top left) that counts toward progress. */
    setRegion(r) { region = r; },
    resize() { measure(); uploadAux(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
