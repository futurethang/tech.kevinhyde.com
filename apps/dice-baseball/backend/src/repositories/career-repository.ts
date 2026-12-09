/**
 * Where a manager's career (points, upgrades, place on the ladder) is kept:
 * a JSONB column on the user row, or a map in memory for tests.
 */

import { getDataStore } from '../config.js';
import { getSupabase } from '../services/db.js';
import type { Career } from '../services/career.js';

export interface CareerRepository {
  get(userId: string): Promise<Career | null>;
  save(userId: string, career: Career): Promise<void>;
  clear(): Promise<void>;
}

export class InMemoryCareerRepository implements CareerRepository {
  private readonly careers = new Map<string, Career>();

  async get(userId: string): Promise<Career | null> {
    const career = this.careers.get(userId);
    return career ? structuredClone(career) : null;
  }

  async save(userId: string, career: Career): Promise<void> {
    this.careers.set(userId, structuredClone(career));
  }

  async clear(): Promise<void> {
    this.careers.clear();
  }
}

export class SupabaseCareerRepository implements CareerRepository {
  async get(userId: string): Promise<Career | null> {
    const { data, error } = await getSupabase().from('users').select('career').eq('id', userId).maybeSingle();
    if (error) throw error;
    return (data?.career as Career | null) ?? null;
  }

  async save(userId: string, career: Career): Promise<void> {
    const { error } = await getSupabase().from('users').update({ career }).eq('id', userId);
    if (error) throw error;
  }

  async clear(): Promise<void> {
    throw new Error('Refusing to clear careers in Supabase');
  }
}

export const careerRepository: CareerRepository =
  getDataStore() === 'supabase' ? new SupabaseCareerRepository() : new InMemoryCareerRepository();
