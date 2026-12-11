// The clue editor. Talks to /api/admin with the passphrase on every request;
// the passphrase is kept in this browser's localStorage after the first entry.
import QRCode from 'qrcode';
import { sheetMarkup, SHEET_CSS } from '../../../apps/xmas/qr-sheet.mjs';

const KEY = 'xmas-edit-key';
const api = document.documentElement.dataset.api;
const $ = (id) => document.getElementById(id);
const EFFECT_NAMES = { steam: 'Steamy window', frost: 'Frosted window', scratch: 'Scratch card', candle: 'Invisible ink' };

let key = '';
try { key = localStorage.getItem(KEY) || ''; } catch { /* private mode: ask every time */ }
let teams = [];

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
    $('gate').hidden = true;
    $('editor').hidden = false;
    renderCards(data.effects);
  } catch (err) {
    if (err.status === 401) { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
    showGate(err.status ? err.message : 'Could not reach the server. Check the connection and try again.');
  }
}

$('gate').addEventListener('submit', (e) => {
  e.preventDefault();
  key = $('key').value;
  $('gate-msg').textContent = 'Checking…';
  unlock();
});
$('signout').addEventListener('click', () => {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  key = '';
  $('key').value = '';
  showGate();
});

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

// ----------------------------------------------------------------- cards --
function renderCards(effects) {
  const host = $('cards');
  host.textContent = '';
  for (const team of teams) host.append(card(team, effects));
}

function card(team, effects) {
  const node = $('card-template').content.firstElementChild.cloneNode(true);
  const q = (sel) => node.querySelector(sel);
  const title = q('.f-title'), body = q('.f-body'), published = q('.f-published');
  const thumb = q('.thumb'), status = q('.status'), save = q('.save'), pill = q('.pill');
  q('h2').textContent = `Team ${team.team}`;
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
    if (message !== undefined) { status.textContent = message; status.dataset.kind = kind || ''; }
    else if (dirty) { status.textContent = 'Unsaved changes. Preview shows the last save.'; status.dataset.kind = 'warn'; }
    else if (status.dataset.kind === 'warn') { status.textContent = ''; status.dataset.kind = ''; }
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
    } catch (err) {
      if (err.status === 401) { showGate('The passphrase was rejected. Enter it again; your text is still here.'); $('editor').hidden = false; }
      showState(`Not saved. ${err.status ? err.message : 'No connection; try again.'}`, 'error');
    } finally {
      save.disabled = false;
    }
  });

  return node;
}

window.addEventListener('beforeunload', (e) => {
  if (document.querySelector('.save[data-dirty="true"]')) e.preventDefault();
});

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
