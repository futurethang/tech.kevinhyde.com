import { randomUUID } from 'crypto';
import { getDataStore } from '../config.js';
import { getSupabase } from '../services/db.js';

export interface StoredUser {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  createdAt: string;
}

export interface NewUser {
  email: string;
  username: string;
  passwordHash: string;
}

export class DuplicateUserError extends Error {
  constructor(public readonly field: 'email' | 'username') {
    super(`${field} already registered`);
  }
}

export interface UserRepository {
  create(user: NewUser): Promise<StoredUser>;
  getByEmail(email: string): Promise<StoredUser | null>;
  clear(): Promise<void>;
}

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, StoredUser>();

  async create(input: NewUser): Promise<StoredUser> {
    const email = input.email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === email) throw new DuplicateUserError('email');
      if (user.username.toLowerCase() === input.username.toLowerCase()) {
        throw new DuplicateUserError('username');
      }
    }

    const user: StoredUser = {
      id: randomUUID(),
      email,
      username: input.username,
      passwordHash: input.passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    return user;
  }

  async getByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalized) return user;
    }
    return null;
  }

  async clear(): Promise<void> {
    this.users.clear();
  }
}

interface UserRow {
  id: string;
  email: string;
  username: string;
  password_hash: string | null;
  created_at: string;
}

function toUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    passwordHash: row.password_hash ?? '',
    createdAt: row.created_at,
  };
}

export class SupabaseUserRepository implements UserRepository {
  async create(input: NewUser): Promise<StoredUser> {
    const { data, error } = await getSupabase()
      .from('users')
      .insert({
        email: input.email.toLowerCase(),
        username: input.username,
        password_hash: input.passwordHash,
      })
      .select('id, email, username, password_hash, created_at')
      .single();

    if (error) {
      // 23505 = unique_violation; the constraint name tells us which column
      if (error.code === '23505') {
        throw new DuplicateUserError(error.message.includes('username') ? 'username' : 'email');
      }
      throw error;
    }
    return toUser(data as UserRow);
  }

  async getByEmail(email: string): Promise<StoredUser | null> {
    const { data, error } = await getSupabase()
      .from('users')
      .select('id, email, username, password_hash, created_at')
      .eq('email', email.toLowerCase())
      .maybeSingle();

    if (error) throw error;
    return data ? toUser(data as UserRow) : null;
  }

  async clear(): Promise<void> {
    throw new Error('Refusing to clear users in Supabase');
  }
}

export const userRepository: UserRepository =
  getDataStore() === 'supabase' ? new SupabaseUserRepository() : new InMemoryUserRepository();
