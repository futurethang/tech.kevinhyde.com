import { describe, it, expect, afterEach, vi } from 'vitest';
import { assertConfig, getDataStore, getJwtSecret } from '../../config.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('config', () => {
  it('requires JWT_SECRET instead of falling back to a default', () => {
    vi.stubEnv('JWT_SECRET', '');
    expect(() => getJwtSecret()).toThrow('JWT_SECRET is not set');
    expect(() => assertConfig()).toThrow(/JWT_SECRET/);
  });

  it('defaults to Supabase outside tests and requires its credentials', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('DATA_STORE', undefined as unknown as string);
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_SERVICE_KEY', '');

    expect(getDataStore()).toBe('supabase');
    expect(() => assertConfig()).toThrow('Missing required environment variables: SUPABASE_URL, SUPABASE_SERVICE_KEY');
  });

  it('never allows in-memory storage in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DATA_STORE', 'memory');
    expect(() => getDataStore()).toThrow('not allowed in production');
  });

  it('rejects unknown data stores', () => {
    vi.stubEnv('DATA_STORE', 'redis');
    expect(() => getDataStore()).toThrow('DATA_STORE must be');
  });
});
