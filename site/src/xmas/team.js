// A team's page. It knows only its own slug (from the address bar) and asks
// the server for that one clue.
import { EFFECTS, THEMES, LIGHTS } from './reveal/index.js';
import { createReveal } from './reveal/engine.js';
import { createFallback } from './reveal/fallback2d.js';
import { createAudio } from './audio.js';
import { renderRich, buildAux } from './text.js';

const $ = (id) => document.getElementById(id);
const api = document.documentElement.dataset.api;
const params = new URLSearchParams(location.search);
const slug = location.pathname.split('/').filter(Boolean).pop() || '';
const letter = /^[a-d]-/.test(slug) ? slug[0].toUpperCase() : '?';
const preview = params.get('preview') === '1';

const stage = $('stage'), clue = $('clue'), cover = $('cover'), landing = $('landing');
const titleEl = $('clue-title'), bodyEl = $('clue-body'), photoEl = $('clue-photo');
const statusEl = $('status');

$('team-letter').textContent = letter;
document.title = `Team ${letter}`;
if (preview) $('preview-tag').hidden = false;

async function load() {
  const headers = {};
  if (preview) {
    let key = '';
    try { key = localStorage.getItem('xmas-edit-key') || ''; } catch { /* ignore */ }
    if (!key) throw new Error('Preview only works on the phone that is signed in to the editor.');
    headers.Authorization = `Bearer ${encodeURIComponent(key)}`;
  }
  let res;
  try {
    res = await fetch(`${api}/api/clue?slug=${encodeURIComponent(slug)}${preview ? '&preview=1' : ''}`, { headers, cache: 'no-store' });
  } catch {
    throw new Error('The elves’ workshop is not answering. Check the connection and try again.');
  }
  if (res.status === 404) throw new Error('This card is not one of ours. Scan it again?');
  if (res.status === 401) throw new Error('Preview needs the editor passphrase. Open the editor and sign in again.');
  if (!res.ok) throw new Error('The elves’ workshop is not answering.');
  return res.json();
}

function fail(message) {
  statusEl.textContent = '';
  const p = document.createElement('p');
  p.textContent = message;
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = 'Try again';
  again.addEventListener('click', () => location.reload());
  statusEl.append(p, again);
  statusEl.hidden = false;
}

/** Shrink the type, then the photo, until the whole clue fits on one screen under the cover. */
function fit() {
  let size = Math.min(34, Math.max(20, stage.clientWidth * 0.062));
  let photo = 34;
  const apply = () => { clue.style.fontSize = `${size}px`; clue.style.setProperty('--photo-max', `${photo}vh`); };
  const over = () => clue.scrollHeight > clue.clientHeight + 1;
  apply();
  while (size > 15 && over()) { size -= 1; apply(); }
  while (photo > 16 && over()) { photo -= 2; apply(); }
  while (size > 11 && over()) { size -= 1; apply(); }
}

/** The part of the stage the clue occupies, padded, and never tiny. */
function clueRegion(tight) {
  const s = stage.getBoundingClientRect();
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const el of [titleEl, bodyEl]) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    x0 = Math.min(x0, (r.left - s.left) / s.width); x1 = Math.max(x1, (r.right - s.left) / s.width);
    y0 = Math.min(y0, (r.top - s.top) / s.height); y1 = Math.max(y1, (r.bottom - s.top) / s.height);
  }
  const grow = (a, b, min) => {
    const mid = (a + b) / 2, half = Math.max(min, b - a + 0.08) / 2;
    return [Math.max(0.02, mid - half), Math.min(0.98, mid + half)];
  };
  [x0, x1] = grow(x0, x1, tight ? 0 : 0.8);
  [y0, y1] = grow(y0, y1, tight ? 0 : 0.42);
  return { x0, y0, x1, y1 };
}

function typeTitle(text) {
  titleEl.textContent = '';
  if (!text) { titleEl.hidden = true; return 0; }
  titleEl.setAttribute('aria-label', text);
  const step = Math.min(55, 900 / text.length);
  [...text].forEach((ch, i) => {
    const span = document.createElement('span');
    span.textContent = ch;
    span.setAttribute('aria-hidden', 'true');
    span.style.animationDelay = `${i * step}ms`;
    titleEl.append(span);
  });
  return text.length * step;
}

const rgba = (hexColor, alpha) => `rgba(${[1, 3, 5].map((i) => parseInt(hexColor.slice(i, i + 2), 16)).join(',')},${alpha.toFixed(3)})`;

/** The lights outside the window, as a page background that matches the shaders' exp(-d²/r²). */
function paintLights() {
  stage.style.backgroundImage = [...LIGHTS].reverse().map((l) =>
    `radial-gradient(circle ${l.r * 2}px at ${l.x * 100}% ${l.y * 100}%, ${rgba(l.color, l.w)} 0, ${rgba(l.color, l.w * 0.61)} 35%, ${rgba(l.color, l.w * 0.14)} 70%, ${rgba(l.color, 0)} 100%)`).join(',');
}

async function start(data) {
  const name = EFFECTS[params.get('fx')] ? params.get('fx') : (EFFECTS[data.effect] ? data.effect : 'steam');
  const effect = EFFECTS[name];
  document.documentElement.dataset.fx = name;
  $('hint').textContent = effect.instruction;
  if (effect.lights) paintLights();

  // The whole clue, photo included, sits under the cover from the start:
  // the cover only ever leaves where it is rubbed.
  titleEl.textContent = data.title || '';
  titleEl.hidden = !data.title;
  renderRich(bodyEl, data.body);
  if (data.photo) {
    const img = new Image();
    img.alt = 'Photo clue';
    img.src = data.photo;
    photoEl.append(img);
    photoEl.hidden = false;
    try { await img.decode(); } catch { /* shown as a broken image at worst */ }
  }
  fit();

  const audio = createAudio(name);
  const mute = $('mute');
  const showMute = () => {
    mute.setAttribute('aria-pressed', String(audio.muted));
    mute.textContent = audio.muted ? 'Sound off' : 'Sound on';
  };
  showMute();
  mute.hidden = false;
  mute.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); showMute(); });

  let reveal = null, progress = 0, lastTouch = Infinity, chimed = false, over = false;
  const options = {
    canvas: cover, effect, letter, audio, theme: THEMES[name],
    lights: effect.lights ? LIGHTS : [],
    buildAux: () => buildAux(stage, clue, letter),
    onReady() { clue.classList.add('ready'); },
    onFirstTouch() { audio.unlock(); },
    onTouch() { lastTouch = Date.now(); landing.classList.add('gone'); },
    onProgress(cleared) {
      progress = cleared;
      // A small reward for finishing the job. Nothing on screen changes.
      if (cleared > 0.85 && !chimed) { chimed = true; audio.chime(); }
    },
    // Only the "show without the effect" button ends the cover.
    onFinishStart() { audio.finish(); landing.classList.add('gone'); clue.classList.add('leaving'); },
    onDone() { finished(); },
  };
  const wantGl = params.get('gl') !== '0';
  reveal = (wantGl && createReveal(options)) || createFallback(options);
  if (!reveal) { finished(); return; }
  reveal.setRegion(clueRegion(effect.tightRegion));

  // If they stop early, show the moving finger again.
  const nudge = setInterval(() => {
    if (reveal.isDown()) lastTouch = Date.now();
    if (!over && progress < 0.5 && Date.now() - lastTouch > 7000) {
      landing.classList.add('again');
      landing.classList.remove('gone');
    }
  }, 1000);

  // Unlock sound on any touch, including the mute button and the page edge.
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  $('skip').addEventListener('click', () => { audio.unlock(); reveal.finishNow(); });

  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { fit(); reveal.resize(); reveal.setRegion(clueRegion(effect.tightRegion)); }, 150);
  };
  window.addEventListener('resize', onResize);

  function finished() {
    if (over) return;
    over = true;
    clearInterval(nudge);
    window.removeEventListener('resize', onResize);
    audio.chime();
    cover.classList.add('gone');
    $('skip').remove();
    setTimeout(() => { reveal?.dispose(); cover.remove(); landing.remove(); }, 900);

    document.documentElement.classList.add('revealed');
    clue.classList.add('ready');
    clue.classList.remove('leaving');
    const wait = typeTitle(data.title || '');
    bodyEl.style.animationDelay = `${Math.min(wait, 900) + 150}ms`;
    photoEl.style.animationDelay = `${Math.min(wait, 900) + 700}ms`;
  }
}

load().then(start).catch((err) => fail(err.message || 'Something went wrong.'));
