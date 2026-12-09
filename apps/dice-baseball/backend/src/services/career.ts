/**
 * The manager's career: points earned in games, the front office they are
 * spent in, and the pennant chase, a ladder of ever tougher opponents.
 */

import { careerRepository } from '../repositories/career-repository.js';
import type { GameReport, ManagerConfig, MomentKind } from './manager.js';

export type UpgradeKey = 'hitting' | 'pitching' | 'scouting' | 'bench';

export interface Career {
  /** Spendable balance. */
  points: number;
  lifetimePoints: number;
  /** Index into LADDER of the next opponent. */
  rung: number;
  season: number;
  wins: number;
  losses: number;
  gamesPlayed: number;
  pennants: number;
  bestGame: number;
  upgrades: Record<UpgradeKey, number>;
}

export interface Stage {
  name: string;
  clubId: string;
  blurb: string;
  cpuTilt: number;
}

/** Nine stops, one per inning, from a soft landing to the best club in baseball. */
export const LADDER: Stage[] = [
  { name: 'Spring Training', clubId: 'COL', blurb: 'Games that don’t count. Learn the signs.', cpuTilt: -0.1 },
  { name: 'Opening Day', clubId: 'CWS', blurb: 'Bunting on the rails, hope in the air.', cpuTilt: -0.07 },
  { name: 'First Road Trip', clubId: 'MIA', blurb: 'Their park, their crowd.', cpuTilt: -0.04 },
  { name: 'Dog Days', clubId: 'PIT', blurb: 'August heat. Nobody gives an inch.', cpuTilt: -0.02 },
  { name: 'Rivalry Week', clubId: 'BOS', blurb: 'They have circled this one too.', cpuTilt: 0 },
  { name: 'Pennant Race', clubId: 'HOU', blurb: 'Every game is a must-win now.', cpuTilt: 0.015 },
  { name: 'Division Series', clubId: 'PHI', blurb: 'October. The lights get brighter.', cpuTilt: 0.03 },
  { name: 'Championship Series', clubId: 'NYY', blurb: 'One step from the big one.', cpuTilt: 0.045 },
  { name: 'World Series', clubId: 'LAD', blurb: 'Win it and they hang a pennant.', cpuTilt: 0.06 },
];

/** Each pennant won makes the next season a little harder. */
const SEASON_TILT = 0.02;

export interface UpgradeInfo {
  key: UpgradeKey;
  name: string;
  role: string;
  blurb: string;
  /** What one level buys, for display. */
  perLevel: string;
}

export const MAX_UPGRADE_LEVEL = 5;
const COACH_TILT_PER_LEVEL = 0.015;
const BASE_MOMENT_BUDGET = 6;

export const UPGRADES: UpgradeInfo[] = [
  { key: 'hitting', name: 'Hitting Coach', role: 'Batting cage', blurb: 'Your hitters see the ball better all game.', perLevel: '+1.5% on base' },
  { key: 'pitching', name: 'Pitching Coach', role: 'Bullpen', blurb: 'Your starter gets more outs on his own.', perLevel: '+1.5% outs' },
  { key: 'scouting', name: 'Advance Scout', role: 'Press box', blurb: 'Better reports make every manager call easier.', perLevel: 'Easier calls' },
  { key: 'bench', name: 'Bench Coach', role: 'Dugout rail', blurb: 'A second pair of eyes finds more big moments.', perLevel: '+1 call a game' },
];

export function upgradeCost(currentLevel: number): number {
  return 400 * (currentLevel + 1);
}

const TITLES: Array<{ at: number; title: string }> = [
  { at: 0, title: 'Rookie Skipper' },
  { at: 600, title: 'Bench Boss' },
  { at: 1800, title: 'Clubhouse Leader' },
  { at: 4000, title: 'Field General' },
  { at: 8000, title: 'Pennant Winner' },
  { at: 15000, title: 'Hall of Famer' },
];

export interface Rank {
  level: number;
  title: string;
  /** Lifetime points where this level began and where the next begins (null at the top). */
  floor: number;
  next: number | null;
}

export function rankFor(lifetimePoints: number): Rank {
  let index = 0;
  for (let i = 0; i < TITLES.length; i++) {
    if (lifetimePoints >= TITLES[i].at) index = i;
  }
  return {
    level: index + 1,
    title: TITLES[index].title,
    floor: TITLES[index].at,
    next: TITLES[index + 1]?.at ?? null,
  };
}

export function newCareer(): Career {
  return {
    points: 0,
    lifetimePoints: 0,
    rung: 0,
    season: 1,
    wins: 0,
    losses: 0,
    gamesPlayed: 0,
    pennants: 0,
    bestGame: 0,
    upgrades: { hitting: 0, pitching: 0, scouting: 0, bench: 0 },
  };
}

export class CareerError extends Error {
  constructor(public readonly code: 'validation_error' | 'not_enough_points' | 'maxed_out', message: string) {
    super(message);
  }
}

/**
 * Load a manager's career. A storage failure (say, the column not migrated
 * yet) must not stop anyone playing, so it falls back to a fresh career.
 */
export async function getCareer(userId: string): Promise<Career> {
  try {
    const stored = await careerRepository.get(userId);
    if (!stored) return newCareer();
    const fresh = newCareer();
    return { ...fresh, ...stored, upgrades: { ...fresh.upgrades, ...stored.upgrades } };
  } catch (error) {
    console.error(`Could not load career for ${userId}:`, error);
    return newCareer();
  }
}

export function stageFor(career: Career): Stage {
  return LADDER[Math.min(career.rung, LADDER.length - 1)];
}

/** Manager calls are taught one mechanic at a time over the first games. */
function kindsFor(gamesPlayed: number): MomentKind[] {
  if (gamesPlayed === 0) return ['greenLight', 'moundVisit'];
  if (gamesPlayed === 1) return ['greenLight', 'moundVisit', 'signs'];
  return ['greenLight', 'moundVisit', 'signs', 'shift'];
}

/** The rules a game is played under, fixed when it starts. */
export function configFor(career: Career, counts: boolean): ManagerConfig {
  const stage = stageFor(career);
  return {
    career: counts,
    rung: career.rung,
    season: career.season,
    stageName: counts ? stage.name : 'Exhibition',
    cpuTilt: counts ? stage.cpuTilt + (career.season - 1) * SEASON_TILT : 0,
    battingTilt: career.upgrades.hitting * COACH_TILT_PER_LEVEL,
    pitchingTilt: career.upgrades.pitching * COACH_TILT_PER_LEVEL,
    momentBudget: BASE_MOMENT_BUDGET + career.upgrades.bench,
    level: Math.min(5, 1 + Math.floor(career.rung / 2) + (career.season - 1)),
    ease: career.upgrades.scouting,
    kinds: kindsFor(career.gamesPlayed),
  };
}

export interface GameForCareer {
  points: number;
  won: boolean;
  /** False for exhibitions: points are banked but the ladder does not move. */
  counts: boolean;
}

/** Bank a finished game: points always, the ladder only when it counted and was won. */
export async function recordGame(userId: string, game: GameForCareer): Promise<GameReport> {
  const career = await getCareer(userId);
  career.points += game.points;
  career.lifetimePoints += game.points;
  career.gamesPlayed += 1;
  career.bestGame = Math.max(career.bestGame, game.points);
  if (game.won) career.wins += 1;
  else career.losses += 1;

  let promoted = false;
  let pennant = false;
  if (game.counts && game.won) {
    promoted = true;
    if (career.rung >= LADDER.length - 1) {
      pennant = true;
      career.pennants += 1;
      career.season += 1;
      career.rung = 0;
    } else {
      career.rung += 1;
    }
  }

  try {
    await careerRepository.save(userId, career);
  } catch (error) {
    console.error(`Could not save career for ${userId}:`, error);
  }

  return {
    won: game.won,
    total: game.points,
    promoted,
    pennant,
    nextStageName: game.counts ? stageFor(career).name : null,
  };
}

export async function buyUpgrade(userId: string, key: string): Promise<Career> {
  const info = UPGRADES.find((upgrade) => upgrade.key === key);
  if (!info) throw new CareerError('validation_error', 'Unknown upgrade');

  const career = await getCareer(userId);
  const level = career.upgrades[info.key];
  if (level >= MAX_UPGRADE_LEVEL) throw new CareerError('maxed_out', `${info.name} is already at the top level`);
  const cost = upgradeCost(level);
  if (career.points < cost) throw new CareerError('not_enough_points', `You need ${cost - career.points} more points`);

  career.points -= cost;
  career.upgrades[info.key] = level + 1;
  await careerRepository.save(userId, career);
  return career;
}

/** Everything the clubhouse screen shows. */
export async function careerSummary(userId: string) {
  const career = await getCareer(userId);
  return {
    career,
    rank: rankFor(career.lifetimePoints),
    ladder: LADDER.map((stage, index) => ({
      name: stage.name,
      clubId: stage.clubId,
      blurb: stage.blurb,
      status: index < career.rung ? 'won' : index === career.rung ? 'next' : 'locked',
    })),
    upgrades: UPGRADES.map((upgrade) => {
      const level = career.upgrades[upgrade.key];
      return { ...upgrade, level, maxLevel: MAX_UPGRADE_LEVEL, cost: level >= MAX_UPGRADE_LEVEL ? null : upgradeCost(level) };
    }),
  };
}

export async function clearCareers(): Promise<void> {
  await careerRepository.clear();
}
