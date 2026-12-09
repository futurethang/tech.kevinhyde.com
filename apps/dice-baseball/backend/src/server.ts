import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { HealthResponse, ApiError } from './types/index.js';
import { authMiddleware } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import mlbRoutes from './routes/mlb.js';
import teamRoutes from './routes/teams.js';
import gameRoutes from './routes/games.js';
import clubRoutes from './routes/clubs.js';
import careerRoutes from './routes/career.js';
import devRoutes from './routes/dev.js';
import { assertConfig } from './config.js';

export function createApp() {
  assertConfig();

  const app = express();
  // Behind Vercel's proxy; needed for correct client IPs and protocol
  app.set('trust proxy', 1);

  // CORS must come before helmet for proper preflight handling
  app.use(cors({
    origin: process.env.CORS_ORIGIN || ['http://localhost:5173', 'http://localhost:5174'],
    credentials: true,
  }));
  
  // Security middleware with relaxed CSP for development
  app.use(helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
    crossOriginEmbedderPolicy: false,
  }));

  // Body parsing
  app.use(express.json());

  // Health check endpoint (no auth required). /api/health is what the
  // deployed site exposes; /health is kept for local tooling.
  const health = (_req: Request, res: Response<HealthResponse>) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
    });
  };
  app.get('/health', health);
  app.get('/api/health', health);

  // Protected routes use auth middleware
  app.get('/api/protected', authMiddleware, (req: Request, res: Response) => {
    res.json({ message: 'You are authenticated', user: (req as unknown as { user: unknown }).user });
  });

  // Auth routes (no auth required)
  app.use('/api/auth', authRoutes);

  // MLB routes
  app.use('/api/mlb', mlbRoutes);

  // Team routes
  app.use('/api/teams', teamRoutes);

  // Game routes
  app.use('/api/games', gameRoutes);
  app.use('/api/clubs', clubRoutes);
  app.use('/api/career', careerRoutes);

  // Dev-only routes for local R&D tooling
  if (process.env.NODE_ENV !== 'production') {
    app.use('/api/dev', devRoutes);
  }

  // 404 handler
  app.use((_req: Request, res: Response<ApiError>) => {
    res.status(404).json({
      error: 'not_found',
      message: 'Endpoint not found',
    });
  });

  // Error handler
  app.use((err: Error, _req: Request, res: Response<ApiError>, _next: NextFunction) => {
    console.error('Server error:', err);
    res.status(500).json({
      error: 'internal_error',
      message: 'An internal server error occurred',
    });
  });

  return { app };
}
