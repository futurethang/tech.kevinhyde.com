// The game editor: the "Four paths to the lock" diagram, where every step can
// be tapped and written in. Talks to /api/admin with the passphrase on every
// request; the passphrase is kept in this browser's localStorage after the
// first entry.
import QRCode from 'qrcode';
import { sheetMarkup, SHEET_CSS } from '../../../apps/xmas/qr-sheet.mjs';
import { STEPS, LETTERS, TWELVE_DAYS, mergeGame, applyChanges } from '../../../apps/xmas/game.mjs';

const KEY = 'xmas-edit-key';
const LOCAL_GAME = 'xmas-game-local';
const api = document.documentElement.dataset.api;
const $ = (id) => document.getElementById(id);
const EFFECT_NAMES = { steam: 'Steamy window', frost: 'Frosted window', scratch: 'Scratch card', candle: 'Invisible ink' };
const COLOR = { A: 'var(--A)', B: 'var(--B)', C: 'var(--C)', D: 'var(--D)' };
const CROSSWORD_APP = '/apps/xmas-crossword/';

let key = '';
try { key = localStorage.getItem(KEY) || ''; } catch { /* private mode: ask every time */ }
let teams = [];     // the four clue records, from the server
let effects = [];
let game = mergeGame(null);
let local = false;  // true when the API is too old to store the game plan
const cards = {};   // the clue editor card of each team, built once

async function call(method, path, body) {
  const res = await fetch(`${api}${path}`, {
    method,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${encodeURIComponent(key)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Server said ${res.status}.`), { status: res.status });
  return data;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const team = (L) => teams.find((t) => t.team === L);
const digitOf = (L) => game.teams[L].day;
const dayLine = (n) => (n ? TWELVE_DAYS[n - 1] : '');

// ------------------------------------------------------------------ gate --
function showGate(message = '') {
  $('editor').hidden = true;
  $('sheet-view').hidden = true;
  $('gate').hidden = false;
  $('gate-msg').textContent = message;
  $('key').focus();
}

async function unlock() {
  try {
    const data = await call('GET', '/api/admin');
    try { localStorage.setItem(KEY, key); } catch { /* ignore */ }
    teams = data.teams;
    effects = data.effects;
    await takeGame(data.game);
    for (const t of teams) {
      cards[t.team] = card(t);
      $('card-home').append(cards[t.team]);
    }
    $('gate').hidden = true;
    $('editor').hidden = false;
    render();
  } catch (err) {
    if (err.status === 401) { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
    showGate(err.status ? err.message : 'Could not reach the server. Check the connection and try again.');
  }
}

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_GAME) || 'null'); } catch { return null; }
}

/** Uses the server's game plan, or this browser's copy if the API cannot store one yet. */
async function takeGame(serverGame) {
  local = !serverGame;
  const saved = readLocal();
  if (local) {
    game = mergeGame(saved);
  } else {
    game = mergeGame(serverGame);
    // Notes written here before the API could store them: move them up once.
    if (saved && saved.updatedAt && !game.updatedAt) {
      const set = {};
      const draft = mergeGame(saved);
      for (const L of LETTERS) for (const [k, v] of Object.entries(draft.teams[L])) set[`${L}.${k}`] = v;
      for (const [k, v] of Object.entries(draft.shared)) set[`shared.${k}`] = v;
      try {
        game = mergeGame((await call('PUT', '/api/admin?game=1', { set })).game);
        localStorage.removeItem(LOCAL_GAME);
      } catch { /* try again next time */ }
    }
  }
  const mode = $('mode');
  mode.hidden = !local;
  mode.textContent = local
    ? 'The game plan is saving to this browser only, because the clue API has not been updated yet. Clue text still saves to the server. Once the API is redeployed, this browser’s notes move to the server on the next visit.'
    : '';
}

$('gate').addEventListener('submit', (e) => {
  e.preventDefault();
  key = $('key').value;
  $('gate-msg').textContent = 'Checking…';
  unlock();
});
$('signout').addEventListener('click', () => {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  location.reload();
});

// --------------------------------------------------------------- saving --
// Each keystroke queues its field; the queue is sent 600 ms after typing stops.
let pending = {};
let timer = 0;
let saving = null;

function change(path, value) {
  const problem = applyChanges(game, { [path]: value });
  if (problem) { status(problem, 'error'); return; }
  pending[path] = value;
  clearTimeout(timer);
  status('Saving…');
  timer = setTimeout(flush, 600);
  render();
}

async function flush() {
  clearTimeout(timer);
  if (saving) await saving;
  const set = pending;
  if (!Object.keys(set).length) return;
  pending = {};
  saving = (async () => {
    try {
      if (local) {
        game.updatedAt = new Date().toISOString();
        localStorage.setItem(LOCAL_GAME, JSON.stringify(game));
      } else {
        const result = await call('PUT', '/api/admin?game=1', { set });
        // Keep anything typed while this save was on its way.
        game = mergeGame(result.game);
        applyChanges(game, pending);
      }
      status(`Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`, 'ok');
    } catch (err) {
      pending = { ...set, ...pending };
      if (err.status === 401) showGate('The passphrase was rejected. Enter it again; your changes are kept.');
      status(`Not saved. ${err.status ? err.message : 'No connection; it will retry when you type again.'}`, 'error');
    } finally {
      saving = null;
      render();
    }
  })();
  return saving;
}

function status(text, kind = '') {
  const el = $('step-status');
  el.textContent = text;
  el.dataset.kind = kind;
}

window.addEventListener('beforeunload', (e) => {
  if (Object.keys(pending).length || saving || document.querySelector('.save[data-dirty="true"]')) e.preventDefault();
});
window.addEventListener('pagehide', () => { if (Object.keys(pending).length) flush(); });

// Pick up edits made on another phone when coming back to this tab.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || local || !key || $('step').open || Object.keys(pending).length || saving) return;
  try {
    const data = await call('GET', '/api/admin');
    game = mergeGame(data.game);
    for (const t of data.teams) {
      const mine = team(t.team);
      if (mine && cards[t.team]?.querySelector('.save')?.dataset.dirty !== 'true') Object.assign(mine, t);
    }
    render();
  } catch { /* keep what is on screen */ }
});

// --------------------------------------------------------------- diagram --
const I = {
  phone: '<rect x="6" y="1.5" width="12" height="21" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 7l6 6M9 11l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  pin: '<path d="M12 22s7-6.6 7-12.5A7 7 0 0 0 5 9.5C5 15.4 12 22 12 22z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="9.5" r="2.5" fill="currentColor"/>',
  grid: '<rect x="2" y="2" width="20" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.7 2v20M15.3 2v20M2 8.7h20M2 15.3h20" stroke="currentColor" stroke-width="1.6"/><rect x="15.3" y="2" width="6.7" height="6.7" fill="currentColor"/><rect x="2" y="15.3" width="6.7" height="6.7" fill="currentColor"/>',
  light: '<path d="M3 9h9l5-4v14l-5-4H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M20 8l2-1M20 12h3M20 16l2 1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  pic: '<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="10" r="2" fill="currentColor"/><path d="M3 19l6-6 4 4 3-3 5 5" fill="none" stroke="currentColor" stroke-width="2"/>',
  people: '<circle cx="8" cy="8" r="3.2" fill="currentColor"/><circle cx="16.5" cy="8.5" r="2.7" fill="currentColor"/><path d="M2.5 20c0-4 2.6-6.5 5.5-6.5S13.5 16 13.5 20zM13 20c.3-3.2 1.8-5.2 3.8-5.2s3.9 2 4.2 5.2z" fill="currentColor"/>',
  piece: '<path d="M3 6h6a3 3 0 1 1 6 0h6v6a3 3 0 1 1 0 6v3H3v-6a3 3 0 1 0 0-6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
};
const ic = (n, c = 'currentColor', s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="color:${c}" aria-hidden="true">${I[n]}</svg>`;
const val = (v, empty = 'Tap to add') => (v ? esc(v) : `<em class="empty">${empty}</em>`);
const note = (L, step) => (game.teams[L][`note_${step}`] ? '<span class="has-note" title="Has notes">✎</span>' : '');

// What each step shows in a team's lane.
const CELL = {
  piece: (L, g) => `${ic('piece', COLOR[L])}<span><b>Front: ${val(g.pic1, 'picture 1?')}</b>${g.pic2 ? `Other half at the end: ${esc(g.pic2)}` : `Back: QR to page ${L}`}</span>`,
  app: (L) => {
    const t = team(L);
    return `${ic('phone', COLOR[L])}<span><b>${val(t?.title, 'No clue yet')}</b>${esc(EFFECT_NAMES[t?.effect] || '')} · ${t?.published ? 'published' : '<span class="warn">not published</span>'}</span>`;
  },
  spot: (L, g) => `${ic('pin', COLOR[L])}<span><b>${val(g.crosswordSpot)}</b>Crossword ${L} hiding spot</span>`,
  crossword: (L, g) => `${ic('grid', COLOR[L])}<span><b class="mono">${val(g.password, 'Password?')}</b>Crossword ${L}</span>`,
  uv: (L, g) => `${ic('light', 'var(--uv)')}<span><b>${val(g.uvClue)}</b>UV marker on piece ${L}</span>`,
  pic2: (L, g) => `${ic('pic', COLOR[L])}<span><b>Picture 2: ${val(g.pic2, 'not chosen')}</b>${g.pic2Spot ? `Hidden: ${esc(g.pic2Spot)}` : 'Hiding spot not set'}${g.pic1 ? ` · pairs with ${esc(g.pic1)}` : ''}</span>`,
  rebus: (L, g) => `<span><b>${g.w1 || g.w2 ? `${esc(g.w1 || '?')} + ${esc(g.w2 || '?')}` : '<em class="empty">Tap to add</em>'}</b>${esc(g.phrase)}</span>`,
  digit: (L, g) => (g.day ? `${g.day}<small>${esc(dayLine(g.day))}</small>` : '?<small>Pick a day</small>'),
};

function render() {
  if ($('editor').hidden && !$('step').open) return;
  const T = LETTERS;
  const arrows = `<div class="arr" aria-hidden="true"><span></span>${T.map((L) => `<i style="--k:${COLOR[L]}"></i>`).join('')}</div>`;
  let h = `<div class="row heads"><span class="lab"></span>${T.map((L) => `<div class="t" style="background:${COLOR[L]}">Team ${L}</div>`).join('')}</div>`;
  for (const s of STEPS) {
    h += arrows;
    const lab = `<div class="lab">${esc(s.label)}<small>${esc(s.sub)}</small></div>`;
    if (s.id === 'check') {
      h += `<div class="row">${lab}<button type="button" class="shared" data-step="check">${ic('people', '#1b1a22', 30)}<span><b>${val(game.shared.check)}</b>All four teams</span></button></div>`;
    } else if (s.id === 'lock') {
      const code = T.map((L) => (digitOf(L) && digitOf(L) < 10 ? digitOf(L) : '?')).join('');
      h += `<div class="row">${lab}<button type="button" class="lock" data-step="lock">${T.map((L) => `<span class="dial" style="--k:${COLOR[L]}">${digitOf(L) ?? '?'}<small>Team ${L}</small></span>`).join('')}<span class="lockcap">Combination <b>${code}</b>${game.shared.lock ? ` · ${esc(game.shared.lock)}` : ''}</span></button></div>`;
    } else {
      const cls = s.uv ? 'uv' : s.site ? 'site' : s.digit ? 'digit' : '';
      h += `<div class="row">${lab}${T.map((L) => `<button type="button" class="c ${cls}" style="--k:${COLOR[L]}" data-step="${s.id}" data-team="${L}" aria-label="Team ${L}: ${esc(s.label)}">${CELL[s.id](L, game.teams[L])}${note(L, s.id)}</button>`).join('')}</div>`;
    }
  }
  $('dia').innerHTML = h;
  renderPrep();
  if ($('step').open) refreshStepHeader();
}

const PREP = ['Team', 'Rebus', 'Picture 1 (piece front)', 'Rub-off clue', 'Crossword spot', 'Password', 'UV location clue', 'Picture 2 spot', 'Picture 2', 'Digit'];
function renderPrep() {
  const row = (L) => {
    const g = game.teams[L], t = team(L);
    const clue = t?.title ? `${t.title}${t.published ? '' : ' (not published)'}` : '';
    const vals = [g.phrase, g.pic1, clue, g.crosswordSpot, g.password, g.uvClue, g.pic2Spot, g.pic2];
    const tm = (v) => `<span class="tm" style="color:${COLOR[L]}">${v}</span>`;
    return `<tr><td data-l="${PREP[0]}">${tm(L)}</td>${vals.map((v, i) => `<td data-l="${PREP[i + 1]}"${v ? '' : ' class="todo"'}>${v ? esc(v) : '—'}</td>`).join('')}<td data-l="Digit">${tm(g.day ?? '?')}</td></tr>`;
  };
  $('prep').innerHTML = `<thead><tr>${PREP.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${LETTERS.map(row).join('')}</tbody>`;
}

$('dia').addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (b) openStep(b.dataset.step, b.dataset.team || lastTeam);
});

// ------------------------------------------------------------ step sheet --
let current = { step: null, team: 'A' };
let lastTeam = 'A';

function openStep(stepId, L) {
  if (current.step === 'app') parkCard();
  const step = STEPS.find((s) => s.id === stepId);
  current = { step: stepId, team: L || lastTeam };
  if (!step.shared) lastTeam = current.team;
  status('');
  buildStepBody(step);
  refreshStepHeader();
  const dlg = $('step');
  if (!dlg.open) dlg.showModal();
  $('step').scrollTop = 0;
}

function refreshStepHeader() {
  const step = STEPS.find((s) => s.id === current.step);
  const L = current.team;
  $('step-title').textContent = step.label;
  $('step-sub').textContent = step.shared ? `${step.sub} · all teams` : step.sub;
  $('step-teams').innerHTML = step.shared
    ? '<span class="chip all">All four teams</span>'
    : LETTERS.map((x) => `<button type="button" class="chip" data-team="${x}" style="--k:${COLOR[x]}" aria-pressed="${x === L}">Team ${x}</button>`).join('');
  const i = STEPS.indexOf(step);
  $('step-prev').disabled = i === 0;
  $('step-next').disabled = i === STEPS.length - 1;
}

$('step-teams').addEventListener('click', (e) => {
  const b = e.target.closest('[data-team]');
  if (b && b.dataset.team !== current.team) { flush(); openStep(current.step, b.dataset.team); }
});
$('step-prev').addEventListener('click', () => { flush(); openStep(STEPS[STEPS.findIndex((s) => s.id === current.step) - 1].id, lastTeam); });
$('step-next').addEventListener('click', () => { flush(); openStep(STEPS[STEPS.findIndex((s) => s.id === current.step) + 1].id, lastTeam); });
$('step-close').addEventListener('click', () => $('step').close());
$('step').addEventListener('click', (e) => { if (e.target === $('step')) $('step').close(); });
$('step').addEventListener('close', () => {
  flush();
  if (current.step === 'app') parkCard();
  current.step = null;
  render();
});

function parkCard() {
  const c = cards[current.team];
  if (c && c.parentElement !== $('card-home')) $('card-home').append(c);
}

function field(scope, f, value) {
  const id = `f-${f.id}`;
  const long = f.max > 300;
  const input = long
    ? `<textarea id="${id}" rows="4" maxlength="${f.max}">${esc(value)}</textarea>`
    : `<input id="${id}" type="text" maxlength="${f.max}" value="${esc(value)}" autocomplete="off" />`;
  return `<label>${esc(f.label)}${input}</label>${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}`;
}

function buildStepBody(step) {
  const host = $('step-body');
  host.textContent = '';
  const L = current.team;
  const scope = step.shared ? 'shared' : L;
  const data = step.shared ? game.shared : game.teams[L];

  if (step.clue) {
    host.insertAdjacentHTML('beforeend', `<p class="hint">This is the clue under the rub-off cover on Team ${L}’s page. It saves when you press Save, not as you type, so teams never see a half-written clue.</p>`);
    host.append(cards[L]);
  }

  let html = '';
  for (const f of step.fields) {
    if (f.day) {
      html += `<label>Day of Christmas (gives the digit)<select id="f-day"><option value="">Not chosen</option>${TWELVE_DAYS.map((line, i) => `<option value="${i + 1}" ${data.day === i + 1 ? 'selected' : ''}>${i + 1} · ${esc(line)}</option>`).join('')}</select></label>`;
      html += `<p class="hint" id="day-warn"></p>`;
    } else {
      html += field(scope, f, data[f.id]);
    }
  }
  html += field(scope, { id: `note_${step.id}`, label: 'Notes', max: 2000, hint: 'Only you see these.' }, data[`note_${step.id}`]);
  host.insertAdjacentHTML('beforeend', html);

  // Picture 1 (start of the lane) and picture 2 (end) are two halves of one rebus.
  if (step.id === 'piece' || step.id === 'pic2') {
    const other = step.id === 'piece' ? data.pic2 : data.pic1;
    const where = step.id === 'piece' ? 'picture 2, at the end of the lane' : 'picture 1, on the piece at the start';
    host.insertAdjacentHTML('beforeend', `<p class="hint pair">The other half, ${where}: <b>${other ? esc(other) : 'not chosen yet'}</b>${data.phrase ? ` · together: ${esc(data.phrase)}` : ''}</p>`);
  }
  if (step.id === 'crossword') {
    host.insertAdjacentHTML('beforeend', `<p><a class="link" href="${CROSSWORD_APP}" target="_blank" rel="noopener">Make a crossword for this password ↗</a></p>`);
  }
  if (step.rebus) {
    host.insertAdjacentHTML('beforeend', `<div class="swap"><p class="hint">Trying a different rebus on this path? Swap the whole rebus (both pictures, words, phrase and day) with another team.</p><div class="swap-btns">${LETTERS.filter((x) => x !== L).map((x) => `<button type="button" class="quiet" data-swap="${x}">Swap with Team ${x}</button>`).join('')}</div></div>`);
  }

  for (const f of [...step.fields, { id: `note_${step.id}` }]) {
    const el = host.querySelector(`#f-${f.id}`);
    if (!el) continue;
    el.addEventListener('input', () => {
      if (f.day) {
        const n = el.value ? Number(el.value) : null;
        change(`${scope}.day`, n);
        // Fill the phrase from the song if it is still empty.
        if (n && !game.teams[L].phrase) {
          const phrase = TWELVE_DAYS[n - 1].replace(/^\S+\s/, '');
          change(`${L}.phrase`, phrase[0].toUpperCase() + phrase.slice(1));
        }
        dayWarn();
      } else {
        change(`${scope}.${f.id}`, el.value);
      }
    });
  }
  host.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => swapRebus(L, b.dataset.swap)));
  if (step.digit) dayWarn();
}

function dayWarn() {
  const el = $('day-warn');
  if (!el) return;
  const n = game.teams[current.team].day;
  el.textContent = n >= 10 ? `Day ${n} is two digits, so it cannot fill one dial of the lock.` : n ? `Team ${current.team}’s dial is ${n}.` : '';
  el.dataset.kind = n >= 10 ? 'warn' : '';
}

const REBUS = ['pic1', 'pic2', 'w1', 'w2', 'phrase', 'day', 'note_rebus'];
function swapRebus(a, b) {
  const A = game.teams[a], B = game.teams[b];
  for (const k of REBUS) {
    const va = A[k], vb = B[k];
    change(`${a}.${k}`, vb);
    change(`${b}.${k}`, va);
  }
  flush();
  openStep('rebus', a);
  status(`Swapped with Team ${b}. Picture 1 on piece ${a} and picture 2 now follow the new rebus; hiding spots stayed put.`, 'ok');
}

// ----------------------------------------------------------------- photo --
/** Downscale a camera photo to a JPEG data URL small enough to store. */
async function shrink(file) {
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('That file is not a photo this phone can read.'));
      img.src = URL.createObjectURL(file);
    });
  }
  let max = 1280, quality = 0.8, out = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const k = Math.min(1, max / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(source.width * k);
    canvas.height = Math.round(source.height * k);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL('image/jpeg', quality);
    if (out.length < 600_000) return out;
    max *= 0.82; quality = Math.max(0.6, quality - 0.05);
  }
  return out;
}

// ------------------------------------------------------- clue card (app) --
function card(team) {
  const node = $('card-template').content.firstElementChild.cloneNode(true);
  const q = (sel) => node.querySelector(sel);
  const title = q('.f-title'), body = q('.f-body'), published = q('.f-published');
  const thumb = q('.thumb'), cardStatus = q('.status'), save = q('.save'), pill = q('.pill');
  q('.preview').href = `/xmas/${team.slug}/?preview=1`;

  const fieldset = q('.effects');
  for (const name of effects) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = `fx-${team.team}`;
    radio.value = name;
    const text = document.createElement('span');
    text.textContent = EFFECT_NAMES[name] || name;
    label.append(radio, text);
    fieldset.append(label);
  }
  const effect = () => fieldset.querySelector('input:checked')?.value;

  // `photo` is what will be shown; `photoChange` is what to send: undefined
  // keeps the stored photo, null removes it, a string replaces it.
  let photo = team.photo, photoChange;
  let saved = '';
  const snapshot = () => JSON.stringify([title.value, body.value, effect(), published.checked, photoChange === undefined ? 0 : photoChange]);

  function showPhoto() {
    thumb.hidden = !photo;
    if (photo) thumb.src = photo;
    q('.photo-remove').hidden = !photo;
    q('.photo-label').textContent = photo ? 'Replace photo' : 'Add photo';
  }
  function showState(message, kind) {
    const dirty = snapshot() !== saved;
    pill.textContent = team.published ? 'Published' : 'Hidden';
    pill.dataset.on = String(team.published);
    save.dataset.dirty = String(dirty);
    save.textContent = dirty ? 'Save changes' : 'Saved';
    if (message !== undefined) { cardStatus.textContent = message; cardStatus.dataset.kind = kind || ''; }
    else if (dirty) { cardStatus.textContent = 'Unsaved changes. Preview shows the last save.'; cardStatus.dataset.kind = 'warn'; }
    else if (cardStatus.dataset.kind === 'warn') { cardStatus.textContent = ''; cardStatus.dataset.kind = ''; }
  }

  title.value = team.title;
  body.value = team.body;
  published.checked = team.published;
  (fieldset.querySelector(`input[value="${team.effect}"]`) || fieldset.querySelector('input')).checked = true;
  showPhoto();
  saved = snapshot();
  showState();

  node.addEventListener('input', () => showState());
  q('.f-photo').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    showState('Shrinking photo…');
    try {
      photo = photoChange = await shrink(file);
      showPhoto();
      showState();
    } catch (err) {
      showState(err.message, 'error');
    }
  });
  q('.photo-remove').addEventListener('click', () => {
    photo = null;
    photoChange = team.photo ? null : undefined;
    showPhoto();
    showState();
  });

  save.addEventListener('click', async () => {
    save.disabled = true;
    showState('Saving…');
    try {
      const sent = { title: title.value, body: body.value, effect: effect(), published: published.checked };
      if (photoChange !== undefined) sent.photo = photoChange;
      const result = await call('PUT', `/api/admin?team=${team.team}`, sent);
      Object.assign(team, { title: result.title, body: result.body, effect: result.effect, published: result.published, photo });
      title.value = result.title;
      body.value = result.body;
      photoChange = undefined;
      saved = snapshot();
      const time = new Date(result.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      showState(`Saved at ${time}. ${result.published ? 'Live for the team now.' : 'Not published: the team sees the placeholder.'}`, 'ok');
      render();
    } catch (err) {
      showState(`Not saved. ${err.status ? err.message : 'No connection; try again.'}`, 'error');
    } finally {
      save.disabled = false;
    }
  });

  return node;
}

// -------------------------------------------------------------- QR sheet --
$('print').addEventListener('click', async () => {
  if (!document.getElementById('sheet-css')) {
    const style = document.createElement('style');
    style.id = 'sheet-css';
    style.textContent = SHEET_CSS;
    document.head.append(style);
  }
  // Markup comes from our own server's team list and a local QR encoder.
  $('sheet').innerHTML = await sheetMarkup(teams, QRCode);
  $('editor').hidden = true;
  $('sheet-view').hidden = false;
  window.scrollTo(0, 0);
});
$('sheet-back').addEventListener('click', () => { $('sheet-view').hidden = true; $('editor').hidden = false; });
$('sheet-print').addEventListener('click', () => window.print());

if (key) unlock(); else showGate();
