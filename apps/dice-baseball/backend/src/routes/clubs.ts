/**
 * MLB clubs as ready-made lineups: the quick way to start playing.
 */

import { Router, type Response } from 'express';
import type { AuthenticatedRequest } from '../types/index.js';
import { authMiddleware } from '../middleware/auth.js';
import { CLUBS, findClub, getClubLineup } from '../services/clubs.js';

const router = Router();
router.use(authMiddleware);

/** GET /api/clubs: all 30 clubs */
router.get('/', (_req: AuthenticatedRequest, res: Response) => {
  return res.json({ clubs: CLUBS });
});

/** GET /api/clubs/:id/lineup: the lineup a club would field */
router.get('/:id/lineup', async (req: AuthenticatedRequest, res: Response) => {
  const club = findClub(req.params.id);
  if (!club) {
    return res.status(404).json({ error: 'not_found', message: 'Unknown club' });
  }
  try {
    const lineup = await getClubLineup(club);
    if (!lineup) {
      return res.status(404).json({ error: 'not_found', message: `No roster available for the ${club.nickname}` });
    }
    return res.json({ club, lineup });
  } catch (error) {
    console.error(`Error building lineup for ${club.id}:`, error);
    return res.status(500).json({ error: 'internal_error', message: 'Failed to load club lineup' });
  }
});

export default router;
