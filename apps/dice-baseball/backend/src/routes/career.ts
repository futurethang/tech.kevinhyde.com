/**
 * The manager's career: the pennant chase and the front office.
 */

import { Router, type Response } from 'express';
import type { AuthenticatedRequest } from '../types/index.js';
import { authMiddleware } from '../middleware/auth.js';
import { buyUpgrade, careerSummary, CareerError } from '../services/career.js';

const router = Router();
router.use(authMiddleware);

/** GET /api/career: points, rank, the ladder and what the front office sells */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  return res.json(await careerSummary(req.user!.id));
});

/** POST /api/career/upgrades/:key: spend points on one level of an upgrade */
router.post('/upgrades/:key', async (req: AuthenticatedRequest, res: Response) => {
  try {
    await buyUpgrade(req.user!.id, req.params.key);
    return res.json(await careerSummary(req.user!.id));
  } catch (error) {
    if (error instanceof CareerError) {
      return res.status(error.code === 'validation_error' ? 404 : 400).json({ error: error.code, message: error.message });
    }
    console.error('Error buying upgrade:', error);
    return res.status(500).json({ error: 'internal_error', message: 'Could not complete the upgrade' });
  }
});

export default router;
