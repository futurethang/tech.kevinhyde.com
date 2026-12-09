/**
 * Game Routes - Dice Baseball V2
 * REST API endpoints for game session management
 *
 * Phase 5: Game Session Management
 */

import { Router, type Response } from 'express';
import type { AuthenticatedRequest, ApiError } from '../types/index.js';
import { authMiddleware } from '../middleware/auth.js';
import * as gameService from '../services/game-service.js';
import * as teamService from '../services/team-service.js';
import { validateRoster, validateBattingOrder } from '../services/roster-validation.js';
import { isValidTier, type GameTier } from '../../../contracts/tier.js';
import { CLUBS, findClub, getClubLineup } from '../services/clubs.js';
import { configFor, getCareer, stageFor } from '../services/career.js';
import { isGrade } from '../services/manager.js';

const router = Router();

/** The stage's club, or the first club with a roster when it has none synced. */
async function fieldableClub(clubId: string) {
  const preferred = findClub(clubId);
  for (const club of [preferred, ...CLUBS]) {
    if (club && (await getClubLineup(club))) return club;
  }
  return preferred;
}

// All game routes require authentication
router.use(authMiddleware);

/**
 * POST /api/games
 * Create a new game session
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const { teamId, tier: requestedTier } = req.body;

    // Validate tier (optional, defaults to 'arcade')
    const tier: GameTier = requestedTier && isValidTier(requestedTier) ? requestedTier : 'arcade';

    // Validate team ID
    if (!teamId) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Team ID is required',
      });
    }

    // Get the team
    const team = await teamService.getTeamById(teamId);

    if (!team) {
      return res.status(404).json({
        error: 'not_found',
        message: 'Team not found',
      });
    }

    // Verify team ownership
    if (team.userId !== userId) {
      return res.status(403).json({
        error: 'forbidden',
        message: 'You do not own this team',
      });
    }

    // Verify roster is valid (real validation, not just flag)
    if (!team.roster || team.roster.length === 0) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Team roster must be complete to start a game',
      });
    }

    const rosterResult = validateRoster(team.roster);
    if (!rosterResult.valid) {
      return res.status(400).json({
        error: 'validation_error',
        message: `Team roster must be complete to start a game: ${rosterResult.errors[0]}`,
      });
    }

    const battingResult = validateBattingOrder(team.roster);
    if (!battingResult.valid) {
      return res.status(400).json({
        error: 'validation_error',
        message: `Team roster must be complete to start a game: ${battingResult.errors[0]}`,
      });
    }

    const bodyMode = req.body?.simMode;
    const bodySeed = req.body?.simSeed;
    const querySeed = typeof req.query.simSeed === 'string' ? req.query.simSeed : undefined;
    const headerSeed = req.header('x-sim-seed') ?? undefined;
    const simMode =
      bodyMode === 'deterministic' || process.env.GAME_SIM_MODE === 'deterministic'
        ? 'deterministic'
        : undefined;
    const simSeed = [bodySeed, querySeed, headerSeed].find(
      (value): value is string => typeof value === 'string' && value.length > 0
    );

    // Create the game
    const hasSimConfig = simMode === 'deterministic' || Boolean(simSeed);
    const game = hasSimConfig
      ? await gameService.createGame(userId, teamId, { mode: simMode, seed: simSeed }, tier)
      : await gameService.createGame(userId, teamId, undefined, tier);

    return res.status(201).json(game);
  } catch (error) {
    console.error('Error creating game:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to create game',
    } as ApiError);
  }
});

/**
 * POST /api/games/cpu
 * Start a game against the computer, which fields a real club.
 * Body: { teamId, opponentClubId?, tier? }; a random club is picked when
 * opponentClubId is omitted.
 */
router.post('/cpu', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { teamId, opponentClubId, tier: requestedTier } = req.body ?? {};
    const tier: GameTier = requestedTier && isValidTier(requestedTier) ? requestedTier : 'arcade';

    if (!teamId) {
      return res.status(400).json({ error: 'validation_error', message: 'Team ID is required' });
    }
    const team = await teamService.getTeamById(teamId);
    if (!team) {
      return res.status(404).json({ error: 'not_found', message: 'Team not found' });
    }
    if (team.userId !== userId) {
      return res.status(403).json({ error: 'forbidden', message: 'You do not own this team' });
    }
    const problem = !team.roster?.length
      ? 'Team roster is empty'
      : validateRoster(team.roster).errors[0] ?? validateBattingOrder(team.roster).errors[0];
    if (problem) {
      return res.status(400).json({
        error: 'validation_error',
        message: `Team roster must be complete to start a game: ${problem}`,
      });
    }

    // A career game meets the next club on the pennant chase; anything else
    // is an exhibition that still pays points
    const counts = req.body?.career === true;
    const career = await getCareer(userId);
    const club = counts
      ? await fieldableClub(stageFor(career).clubId)
      : opponentClubId
        ? findClub(String(opponentClubId))
        : CLUBS[Math.floor(Math.random() * CLUBS.length)];
    if (!club) {
      return res.status(400).json({ error: 'validation_error', message: 'Unknown club' });
    }

    const simSeed = typeof req.body?.simSeed === 'string' && req.body.simSeed ? req.body.simSeed : undefined;
    const game = await gameService.createCpuGame(
      userId,
      teamId,
      club,
      tier,
      simSeed ? { mode: 'deterministic', seed: simSeed } : undefined,
      configFor(career, counts)
    );
    return res.status(201).json(game);
  } catch (error) {
    if (error instanceof gameService.GameError) {
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    console.error('Error creating CPU game:', error);
    return res.status(500).json({ error: 'internal_error', message: 'Failed to create game' } as ApiError);
  }
});

/**
 * POST /api/games/join
 * Join an existing game with a join code
 */
router.post('/join', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const { joinCode, teamId } = req.body;

    // Validate inputs
    if (!joinCode || !teamId) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Join code and team ID are required',
      });
    }

    // Get the team
    const team = await teamService.getTeamById(teamId);

    if (!team) {
      return res.status(404).json({
        error: 'not_found',
        message: 'Team not found',
      });
    }

    // Verify team ownership
    if (team.userId !== userId) {
      return res.status(403).json({
        error: 'forbidden',
        message: 'You do not own this team',
      });
    }

    // Verify roster is valid (real validation, not just flag)
    if (!team.roster || team.roster.length === 0) {
      return res.status(400).json({
        error: 'validation_error',
        message: 'Team roster must be complete to join a game',
      });
    }

    const rosterResult = validateRoster(team.roster);
    if (!rosterResult.valid) {
      return res.status(400).json({
        error: 'validation_error',
        message: `Team roster must be complete to join a game: ${rosterResult.errors[0]}`,
      });
    }

    const battingResult = validateBattingOrder(team.roster);
    if (!battingResult.valid) {
      return res.status(400).json({
        error: 'validation_error',
        message: `Team roster must be complete to join a game: ${battingResult.errors[0]}`,
      });
    }

    // Find the game by join code
    const game = await gameService.getGameByJoinCode(joinCode);

    if (!game) {
      return res.status(404).json({
        error: 'not_found',
        message: 'Game not found with that join code',
      });
    }

    // Check if game is still waiting
    if (game.status !== 'waiting') {
      return res.status(400).json({
        error: 'game_already_started',
        message: 'This game has already started',
      });
    }

    // Prevent joining own game
    if (game.homeUserId === userId) {
      return res.status(400).json({
        error: 'cannot_join_own_game',
        message: 'You cannot join your own game',
      });
    }

    // Join the game
    const updatedGame = await gameService.joinGame(game.id, userId, teamId);

    return res.status(200).json(updatedGame);
  } catch (error) {
    if (error instanceof gameService.GameError && error.code === 'conflict') {
      return res.status(409).json({ error: 'game_already_started', message: 'This game has already started' });
    }
    console.error('Error joining game:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to join game',
    } as ApiError);
  }
});

/**
 * GET /api/games
 * Get all active/waiting games for the current user
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const games = await gameService.getUserActiveGames(userId);

    return res.status(200).json({ games });
  } catch (error) {
    console.error('Error getting games:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to get games',
    } as ApiError);
  }
});

/**
 * GET /api/games/:id
 * Get a specific game by ID
 */
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const { id } = req.params;
    const game = await gameService.getGameById(id);

    if (!game) {
      return res.status(404).json({
        error: 'not_found',
        message: 'Game not found',
      });
    }

    // Verify user is a participant
    if (game.homeUserId !== userId && game.visitorUserId !== userId) {
      return res.status(403).json({
        error: 'forbidden',
        message: 'You are not a participant in this game',
      });
    }

    return res.status(200).json(game);
  } catch (error) {
    console.error('Error getting game:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to get game',
    } as ApiError);
  }
});

/**
 * POST /api/games/:id/forfeit
 * Forfeit the game
 */
router.post('/:id/forfeit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const { id } = req.params;
    const game = await gameService.getGameById(id);

    if (!game) {
      return res.status(404).json({
        error: 'not_found',
        message: 'Game not found',
      });
    }

    // Verify user is a participant
    if (game.homeUserId !== userId && game.visitorUserId !== userId) {
      return res.status(403).json({
        error: 'forbidden',
        message: 'You are not a participant in this game',
      });
    }

    // Verify game is active
    if (game.status !== 'active') {
      return res.status(400).json({
        error: 'game_not_active',
        message: 'Game is not active',
      });
    }

    // Determine winner (opponent of the one forfeiting)
    const winnerId = game.homeUserId === userId ? game.visitorUserId! : game.homeUserId;

    // End the game
    const result = await gameService.endGame(id, winnerId, 'forfeit');

    return res.status(200).json({
      message: 'Game forfeited',
      winnerId: result.winnerId,
      loserId: result.loserId,
    });
  } catch (error) {
    if (error instanceof gameService.GameError) {
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    console.error('Error forfeiting game:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to forfeit game',
    } as ApiError);
  }
});

/**
 * POST /api/games/:id/roll
 * Take your turn. The server rolls the dice; the response carries the play
 * and the updated game. The opponent learns about it via Realtime + refetch.
 */
router.post('/:id/roll', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const call = req.body?.call;
    const result = await gameService.playTurn(
      req.params.id,
      userId,
      call && Number.isInteger(call.id) && isGrade(call.grade) ? { id: call.id, grade: call.grade } : undefined
    );
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof gameService.GameError) {
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    console.error('Error processing roll:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to process roll',
    } as ApiError);
  }
});

/**
 * POST /api/games/:id/heartbeat
 * Sent every few seconds from the game screen. Keeps you "connected" and
 * forfeits an opponent who has been gone longer than the timeout.
 */
router.post('/:id/heartbeat', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Not authenticated' });
    }

    const result = await gameService.heartbeat(req.params.id, userId);
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof gameService.GameError) {
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    console.error('Error processing heartbeat:', error);
    return res.status(500).json({
      error: 'internal_error',
      message: 'Failed to process heartbeat',
    } as ApiError);
  }
});

export default router;
