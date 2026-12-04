/**
 * Runtime configuration. Everything here is read lazily so tests can set env
 * before use, and validated once by assertConfig() when the app is created.
 */

export type DataStore = 'memory' | 'supabase';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not set');
  }
  return secret;
}

/**
 * Where users, teams and games are stored. Defaults to Supabase; in-memory is
 * only allowed for tests and explicit local experiments (DATA_STORE=memory),
 * never in production.
 */
export function getDataStore(): DataStore {
  const explicit = process.env.DATA_STORE;
  const store = explicit ?? (process.env.NODE_ENV === 'test' ? 'memory' : 'supabase');

  if (store !== 'memory' && store !== 'supabase') {
    throw new Error(`DATA_STORE must be "memory" or "supabase", got "${store}"`);
  }
  if (store === 'memory' && process.env.NODE_ENV === 'production') {
    throw new Error('DATA_STORE=memory is not allowed in production');
  }
  return store;
}

/**
 * Fail fast at boot instead of on the first request.
 */
export function assertConfig(): void {
  const missing: string[] = [];
  if (!process.env.JWT_SECRET) missing.push('JWT_SECRET');

  if (getDataStore() === 'supabase') {
    if (!process.env.SUPABASE_URL) missing.push('SUPABASE_URL');
    if (!process.env.SUPABASE_SERVICE_KEY) missing.push('SUPABASE_SERVICE_KEY');
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
