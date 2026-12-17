// Shared by the API routes. Files starting with "_" are not routes on Vercel.
import { createHash, timingSafeEqual } from 'node:crypto';
import { TEAMS, SITE_ORIGIN, EFFECTS, DEFAULT_EFFECT } from '../xmas.config.mjs';
import { mergeGame } from '../game.mjs';

export const MAX_TITLE = 120;
export const MAX_BODY = 4000;
export const MAX_PHOTO = 900_000; // characters of data URL, about 650 KB of JPEG

// ---------------------------------------------------------------- storage --
// Upstash Redis over its REST API, so this project needs no npm packages.
// The Vercel Marketplace integration injects KV_REST_API_* (older installs
// inject UPSTASH_REDIS_REST_*); either pair works.

const memory = new Map(); // only used by dev-server.mjs (XMAS_DEV_MEMORY=1)

function redisEnv() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

export class StoreError extends Error {}

async function redis(command) {
  if (process.env.XMAS_DEV_MEMORY === '1') return memoryCommand(command);
  const env = redisEnv();
  if (!env) throw new StoreError('No Redis store is connected to this project.');
  const res = await fetch(env.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new StoreError(`Redis: ${data.error || res.status}`);
  return data.result;
}

function memoryCommand([op, key, ...args]) {
  switch (op) {
    case 'GET': return memory.has(key) ? memory.get(key) : null;
    case 'MGET': return [key, ...args].map((k) => (memory.has(k) ? memory.get(k) : null));
    case 'SET': memory.set(key, args[0]); return 'OK';
    case 'DEL': memory.delete(key); return 1;
    case 'INCR': memory.set(key, String(Number(memory.get(key) || 0) + 1)); return Number(memory.get(key));
    case 'EXPIRE': return 1;
    default: throw new StoreError(`memory store: ${op} not supported`);
  }
}

const clueKey = (team) => `xmas:clue:${team}`;
const photoKey = (team) => `xmas:photo:${team}`;

function emptyRecord(team) {
  return { title: '', body: '', effect: DEFAULT_EFFECT[team], published: false, updatedAt: null };
}

/** One team's record, including its photo (a data URL or null). */
export async function loadTeam(team) {
  const [raw, photo] = await redis(['MGET', clueKey(team), photoKey(team)]);
  let record = emptyRecord(team);
  if (raw) {
    try { record = { ...record, ...(typeof raw === 'string' ? JSON.parse(raw) : raw) }; } catch { /* keep empty */ }
  }
  // The effect belongs to the team's page, whatever was stored before.
  record.effect = DEFAULT_EFFECT[team];
  return { ...record, photo: photo || null };
}

/** `photo`: undefined keeps the stored photo, null removes it, a string replaces it. */
export async function saveTeam(team, record, photo) {
  const stored = {
    title: record.title,
    body: record.body,
    effect: DEFAULT_EFFECT[team],
    published: record.published,
    updatedAt: new Date().toISOString(),
  };
  await redis(['SET', clueKey(team), JSON.stringify(stored)]);
  if (photo === null) await redis(['DEL', photoKey(team)]);
  else if (typeof photo === 'string') await redis(['SET', photoKey(team), photo]);
  return stored;
}

const GAME_KEY = 'xmas:game';

/** The game plan behind the editor's diagram (never sent to team pages). */
export async function loadGame() {
  const raw = await redis(['GET', GAME_KEY]);
  let stored = null;
  if (raw) {
    try { stored = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { /* start over */ }
  }
  return mergeGame(stored);
}

export async function saveGame(game) {
  game.updatedAt = new Date().toISOString();
  await redis(['SET', GAME_KEY, JSON.stringify(game)]);
  return game;
}

// ------------------------------------------------------------------- auth --

const sha = (s) => createHash('sha256').update(String(s)).digest();

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}

/**
 * Checks the Authorization header against XMAS_EDIT_KEY.
 * Returns 'ok', 'missing' (no key sent), 'wrong', 'locked' (too many bad
 * tries from this address) or 'unconfigured' (the env var is not set).
 */
export async function checkKey(req) {
  const expected = process.env.XMAS_EDIT_KEY;
  if (!expected) return 'unconfigured';
  const header = String(req.headers.authorization || '');
  const sent = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!sent) return 'missing';

  const failKey = `xmas:fail:${clientIp(req)}`;
  let fails = 0;
  try { fails = Number(await redis(['GET', failKey])) || 0; } catch { /* store down: still check the key */ }
  if (fails >= 30) return 'locked';

  // The header carries the passphrase percent-encoded so any characters survive.
  let phrase = sent;
  try { phrase = decodeURIComponent(sent); } catch { /* use as sent */ }
  if (timingSafeEqual(sha(phrase), sha(expected))) return 'ok';

  try {
    await redis(['INCR', failKey]);
    await redis(['EXPIRE', failKey, 600]);
  } catch { /* ignore */ }
  return 'wrong';
}

// ------------------------------------------------------------------- http --

const ALLOWED_ORIGINS = [SITE_ORIGIN];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Sets CORS and no-cache headers. Returns true if the request was a preflight and is finished. */
export function preflight(req, res, methods) {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.includes(origin) || LOCAL.test(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', `${methods}, OPTIONS`);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  // Clue data must never be cached, by browsers or by Vercel's CDN.
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export function query(req) {
  return new URL(req.url, 'http://x').searchParams;
}

export async function readJson(req) {
  if (req.body !== undefined) {
    // Vercel has already parsed it.
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8') || '{}');
    return req.body || {};
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_000_000) throw new Error('too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export function authFailure(res, result) {
  if (result === 'unconfigured') return send(res, 503, { error: 'XMAS_EDIT_KEY is not set on the server.' });
  if (result === 'locked') return send(res, 429, { error: 'Too many wrong tries. Wait ten minutes.' });
  return send(res, 401, { error: 'Wrong passphrase.' });
}

export function fail(res, err) {
  if (err instanceof StoreError) return send(res, 503, { error: err.message });
  console.error(err);
  return send(res, 500, { error: 'Server error.' });
}

export const teamBySlug = (slug) => TEAMS.find((t) => t.slug === slug) || null;
export const teamByLetter = (letter) => TEAMS.find((t) => t.team === letter) || null;
export const isEffect = (name) => EFFECTS.includes(name);
