/**
 * Game sync - keeps the game screen up to date without a WebSocket server.
 *
 * - Turns and forfeits are REST calls; the server rolls and returns the play.
 * - The server broadcasts "game changed" on Supabase Realtime; on that signal
 *   (or a slow poll, if Realtime is unavailable) we refetch the game and
 *   replay any plays we haven't shown yet.
 * - A heartbeat keeps us "connected" on the server, which forfeits a player
 *   who stops sending them. Realtime Presence shows the opponent leaving
 *   instantly; without Realtime, the heartbeat response is used instead.
 *
 * Emits the same events the game screen used with Socket.IO.
 */

import { RealtimeClient, type RealtimeChannel } from '@supabase/realtime-js';
import * as api from './api';
import type { Game, Grade } from '../types';
import type { RollResultEvent } from '../types/contracts/index.js';

const POLL_WITH_REALTIME_MS = 10_000;
const POLL_WITHOUT_REALTIME_MS = 2_000;
const HEARTBEAT_MS = 5_000;
/** Without Presence, an opponent idle longer than this is shown as disconnected. */
const OPPONENT_AWAY_MS = 20_000;
/** Matches the server's forfeit timeout; shown as the countdown when Presence sees a leave. */
const DISCONNECT_TIMEOUT_MS = 60_000;

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

type EventCallback<T = unknown> = (data: T) => void;
const eventHandlers: Map<string, Set<EventCallback>> = new Map();

interface Session {
  gameId: string;
  opponentId: string | null;
  lastVersion: number;
  lastMoveNumber: number;
  ended: boolean;
  opponentAway: boolean;
  realtimeReady: boolean;
  /** Set once Presence has synced; then it, not the heartbeat, drives the banner. */
  presenceSynced: boolean;
  pollTimer?: ReturnType<typeof setTimeout>;
  heartbeatTimer?: ReturnType<typeof setInterval>;
  channel?: RealtimeChannel;
  refreshing: boolean;
  refreshAgain: boolean;
}

let session: Session | null = null;
let realtime: RealtimeClient | null = null;

function emit(event: string, data: unknown): void {
  eventHandlers.get(event)?.forEach((handler) => handler(data));
}

function errorMessage(err: unknown, fallback: string): string {
  return (err as { message?: string })?.message || fallback;
}

function getRealtime(): RealtimeClient | null {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  if (!realtime) {
    realtime = new RealtimeClient(`${SUPABASE_URL.replace(/^http/, 'ws')}/realtime/v1`, {
      params: { apikey: SUPABASE_KEY },
    });
  }
  return realtime;
}

/**
 * Bring the screen up to date with a game snapshot: replay unseen plays in
 * order, then publish the state and, once, the ending.
 */
function applyGame(game: Game): void {
  const current = session;
  if (!current || game.id !== current.gameId) return;
  if ((game.version ?? 0) < current.lastVersion) return;
  current.lastVersion = game.version ?? current.lastVersion;

  const unseen = (game.recentPlays ?? []).filter((play) => play.moveNumber > current.lastMoveNumber);
  for (const play of unseen) {
    current.lastMoveNumber = play.moveNumber;
    emit('game:roll-result', play as RollResultEvent);
  }

  if (game.state) {
    emit('game:state', { state: game.state, tier: game.tier, rules: game.rules });
  }
  if (game.manager) {
    emit('game:manager', game.manager);
  }

  if (game.status === 'completed' && !current.ended) {
    current.ended = true;
    emit('game:ended', { winnerId: game.winnerId, loserId: game.loserId, reason: game.endReason });
  }
}

async function refresh(): Promise<void> {
  const current = session;
  if (!current) return;

  // Coalesce bursts of signals into one request at a time
  if (current.refreshing) {
    current.refreshAgain = true;
    return;
  }

  current.refreshing = true;
  try {
    do {
      current.refreshAgain = false;
      applyGame(await api.getGameById(current.gameId));
    } while (current.refreshAgain && session === current);
  } catch (err) {
    console.warn('Game refresh failed:', err);
  } finally {
    current.refreshing = false;
  }
}

function schedulePoll(): void {
  const current = session;
  if (!current || current.ended) return;

  const delay = current.realtimeReady ? POLL_WITH_REALTIME_MS : POLL_WITHOUT_REALTIME_MS;
  current.pollTimer = setTimeout(async () => {
    await refresh();
    schedulePoll();
  }, delay);
}

function setOpponentAway(current: Session, away: boolean, timeoutMs: number): void {
  if (away && !current.opponentAway) {
    emit('opponent:disconnected', { timeout: timeoutMs });
  } else if (!away && current.opponentAway) {
    emit('opponent:connected', {});
  }
  current.opponentAway = away;
}

async function sendHeartbeat(): Promise<void> {
  const current = session;
  if (!current || current.ended) return;

  try {
    const beat = await api.sendHeartbeat(current.gameId);
    if (session !== current) return;

    if (beat.opponentIdleMs !== null && !current.presenceSynced) {
      setOpponentAway(
        current,
        beat.opponentIdleMs > OPPONENT_AWAY_MS,
        Math.max(0, beat.timeoutMs - beat.opponentIdleMs)
      );
    }

    // e.g. our heartbeat just ended the game because the opponent timed out
    if (beat.version > current.lastVersion) {
      await refresh();
    }
  } catch (err) {
    console.warn('Heartbeat failed:', err);
  }
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    void sendHeartbeat();
    void refresh();
  }
}

/**
 * Start following a game as `userId`. `game` is the snapshot the screen just
 * loaded; it becomes the baseline, so its existing plays are not replayed.
 */
export function watchGame(game: Game, userId: string): void {
  stop();

  const current: Session = {
    gameId: game.id,
    // The computer has no presence to watch
    opponentId: game.opponent === 'cpu' ? null : userId === game.homeUserId ? game.visitorUserId : game.homeUserId,
    lastVersion: -1,
    lastMoveNumber: Math.max(0, ...(game.recentPlays ?? []).map((play) => play.moveNumber)),
    ended: false,
    opponentAway: false,
    realtimeReady: false,
    presenceSynced: false,
    refreshing: false,
    refreshAgain: false,
  };
  session = current;
  applyGame(game);

  // Against the computer this client makes every change itself, so there is
  // nobody to listen for: no channel, heartbeat or polling
  if (game.opponent === 'cpu') return;

  const client = getRealtime();
  if (client) {
    const channel = client.channel(`game:${game.id}`, { config: { presence: { key: userId } } });
    current.channel = channel
      .on('broadcast', { event: 'updated' }, () => void refresh())
      .on('presence', { event: 'sync' }, () => {
        if (session !== current || !current.opponentId) return;
        current.presenceSynced = true;
        const present = current.opponentId in channel.presenceState();
        setOpponentAway(current, !present, DISCONNECT_TIMEOUT_MS);
      })
      .subscribe((status) => {
        if (session !== current) return;
        current.realtimeReady = status === 'SUBSCRIBED';
        if (current.realtimeReady) {
          void channel.track({ online_at: new Date().toISOString() });
          // Catch anything that happened before the subscription was live
          void refresh();
        } else {
          // Presence is unreliable while disconnected; fall back to heartbeats
          current.presenceSynced = false;
        }
      });
  }

  void sendHeartbeat();
  current.heartbeatTimer = setInterval(() => void sendHeartbeat(), HEARTBEAT_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  schedulePoll();
}

/** Stop following the current game. */
export function stop(): void {
  const current = session;
  if (!current) return;
  session = null;

  if (current.pollTimer) clearTimeout(current.pollTimer);
  if (current.heartbeatTimer) clearInterval(current.heartbeatTimer);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (current.channel && realtime) void realtime.removeChannel(current.channel);
}

/** Take our turn; the server rolls. */
export async function rollDice(gameId: string, call?: { id: number; grade: Grade }): Promise<void> {
  try {
    const { game } = await api.rollTurn(gameId, call);
    applyGame(game);
  } catch (err) {
    const code = (err as { error?: string })?.error;
    emit('error', { error: code, message: errorMessage(err, 'Failed to roll') });
    // Our view was stale (e.g. not our turn any more); catch up
    if (code === 'not_your_turn' || code === 'conflict' || code === 'game_not_active') {
      void refresh();
    }
  }
}

export async function forfeitGame(gameId: string): Promise<void> {
  try {
    await api.forfeitGame(gameId);
  } catch (err) {
    emit('error', { error: (err as { error?: string })?.error, message: errorMessage(err, 'Failed to forfeit') });
  }
  await refresh();
}

export function on<T = unknown>(event: string, callback: EventCallback<T>): () => void {
  if (!eventHandlers.has(event)) {
    eventHandlers.set(event, new Set());
  }
  eventHandlers.get(event)!.add(callback as EventCallback);
  return () => {
    eventHandlers.get(event)?.delete(callback as EventCallback);
  };
}

export function clearHandlers(): void {
  eventHandlers.clear();
}
