/**
 * Auth Routes - User registration and login
 */

import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { JWTPayload, ApiError } from '../types/index.js';
import { getJwtSecret } from '../config.js';
import { createTeam, updateRoster } from '../services/team-service.js';
import type { RosterSlot } from '../services/roster-validation.js';
import { userRepository, DuplicateUserError, type StoredUser } from '../repositories/user-repository.js';

const router = Router();

const TOKEN_EXPIRY = '7d';
// Mirrors the users.username CHECK constraints in the database
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

function createTokenForUser(user: StoredUser): string {
  const payload: JWTPayload = {
    sub: user.id,
    email: user.email,
  };

  return jwt.sign(payload, getJwtSecret(), { expiresIn: TOKEN_EXPIRY });
}

async function createStoredUser(email: string, username: string, password: string): Promise<StoredUser> {
  const passwordHash = await bcrypt.hash(password, 10);
  return userRepository.create({ email, username, passwordHash });
}

// ============================================
// REGISTER
// ============================================

interface RegisterRequest {
  email: string;
  username: string;
  password: string;
}

router.post('/register', async (req: Request, res: Response<{ user: { id: string; email: string; username: string }; token: string } | ApiError>) => {
  try {
    const { email, username, password } = req.body as RegisterRequest;

    // Validation
    if (!email || !username || !password) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Email, username, and password are required',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Password must be at least 8 characters',
      });
    }

    if (!USERNAME_PATTERN.test(username)) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Username must be 3-20 characters: letters, numbers or underscores',
      });
    }

    let user: StoredUser;
    try {
      user = await createStoredUser(email, username, password);
    } catch (error) {
      if (error instanceof DuplicateUserError) {
        return res.status(409).json({
          error: 'conflict',
          message: error.field === 'email' ? 'Email already registered' : 'Username already taken',
        });
      }
      throw error;
    }
    const token = createTokenForUser(user);

    // For Quick Dev login (test accounts), create default teams with rosters
    if (email.includes('test') && email.includes('example.com')) {
      await createDefaultTeams(user.id);
    }

    return res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
      },
      token,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'An internal server error occurred',
    });
  }
});

// ============================================
// LOGIN
// ============================================

interface LoginRequest {
  email: string;
  password: string;
}

router.post('/login', async (req: Request, res: Response<{ user: { id: string; email: string; username: string }; token: string } | ApiError>) => {
  try {
    const { email, password } = req.body as LoginRequest;

    // Validation
    if (!email || !password) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Email and password are required',
      });
    }

    const user = await userRepository.getByEmail(email);
    if (!user || !user.passwordHash) {
      return res.status(401).json({
        error: 'unauthorized',
        message: 'Invalid email or password',
      });
    }

    // Check password
    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({
        error: 'unauthorized',
        message: 'Invalid email or password',
      });
    }

    const token = createTokenForUser(user);

    return res.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
      },
      token,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'An internal server error occurred',
    });
  }
});

// ============================================
// CLEAR (for testing)
// ============================================

export async function clearUsers(): Promise<void> {
  await userRepository.clear();
}

export interface DevUserSeed {
  id: string;
  email: string;
  username: string;
  token: string;
}

export async function createDevUserWithDefaultTeams(
  label: string,
  password: string = 'password123'
): Promise<DevUserSeed> {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const email = `test-${label}-${suffix}@example.com`;
  const username = `Dev${label}${suffix.slice(-5)}`;

  const user = await createStoredUser(email, username, password);
  await createDefaultTeams(user.id);

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    token: createTokenForUser(user),
  };
}

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Creates default teams with full rosters for quick dev login
 */
async function createDefaultTeams(userId: string): Promise<void> {
  try {
    // Create Team 1 - All-Stars
    const team1 = await createTeam(userId, 'All-Stars');
    
    // Roster for Team 1 — all IDs from SAMPLE_PLAYERS in mlb-sync.ts
    const roster1: RosterSlot[] = [
      { position: 'CF', mlbPlayerId: 545361, battingOrder: 1 },  // Mike Trout
      { position: '2B', mlbPlayerId: 519317, battingOrder: 2 },  // Marcus Semien
      { position: 'RF', mlbPlayerId: 665742, battingOrder: 3 },  // Juan Soto
      { position: '1B', mlbPlayerId: 605141, battingOrder: 4 },  // Freddie Freeman
      { position: '3B', mlbPlayerId: 621566, battingOrder: 5 },  // Jose Ramirez
      { position: 'SS', mlbPlayerId: 665487, battingOrder: 6 },  // Bobby Witt Jr
      { position: 'LF', mlbPlayerId: 543685, battingOrder: 7 },  // Christian Yelich
      { position: 'C', mlbPlayerId: 502054, battingOrder: 8 },   // Salvador Perez
      { position: 'DH', mlbPlayerId: 608369, battingOrder: 9 },  // Mookie Betts
      { position: 'SP', mlbPlayerId: 622663, battingOrder: null }, // Tarik Skubal
    ];

    await updateRoster(team1.id, roster1);
    console.log(`✅ Created team "${team1.name}" for user ${userId}`);

    // Create Team 2 - Legends
    const team2 = await createTeam(userId, 'Legends');
    
    // Roster for Team 2 — all IDs from SAMPLE_PLAYERS in mlb-sync.ts
    const roster2: RosterSlot[] = [
      { position: 'SS', mlbPlayerId: 665489, battingOrder: 1 },  // Trea Turner
      { position: 'RF', mlbPlayerId: 592450, battingOrder: 2 },  // Aaron Judge
      { position: 'CF', mlbPlayerId: 660271, battingOrder: 3 },  // Shohei Ohtani
      { position: '1B', mlbPlayerId: 660670, battingOrder: 4 },  // Ronald Acuna Jr
      { position: '3B', mlbPlayerId: 621566, battingOrder: 5 },  // Jose Ramirez
      { position: 'LF', mlbPlayerId: 605141, battingOrder: 6 },  // Freddie Freeman
      { position: 'C', mlbPlayerId: 502054, battingOrder: 7 },   // Salvador Perez
      { position: '2B', mlbPlayerId: 519317, battingOrder: 8 },  // Marcus Semien
      { position: 'DH', mlbPlayerId: 608369, battingOrder: 9 },  // Mookie Betts
      { position: 'SP', mlbPlayerId: 594798, battingOrder: null }, // Jacob deGrom
    ];

    await updateRoster(team2.id, roster2);
    console.log(`✅ Created team "${team2.name}" for user ${userId}`);
    
  } catch (error) {
    console.error('Error creating default teams:', error);
    // Don't throw - this is a nice-to-have feature, not critical
  }
}

export default router;
