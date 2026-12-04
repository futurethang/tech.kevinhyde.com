/**
 * Tells clients watching a game that it changed. The message only carries the
 * new version; clients refetch the game over the API, so the server stays the
 * single source of truth and a spoofed message can only cause a harmless refetch.
 */

import { getDataStore } from '../config.js';

export function gameTopic(gameId: string): string {
  return `game:${gameId}`;
}

export async function notifyGameUpdated(gameId: string, version: number): Promise<void> {
  // Without Supabase there is no Realtime; clients fall back to polling
  if (getDataStore() !== 'supabase') return;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return;

  try {
    const response = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [{ topic: gameTopic(gameId), event: 'updated', payload: { version }, private: false }],
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      console.error(`Realtime broadcast for ${gameId} failed: HTTP ${response.status}`);
    }
  } catch (error) {
    // Clients also poll, so a missed broadcast only delays the update
    console.error(`Realtime broadcast for ${gameId} failed:`, error);
  }
}
