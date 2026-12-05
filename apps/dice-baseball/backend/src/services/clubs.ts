/**
 * The 30 MLB clubs and how to field one of them: picks the best available
 * hitter at each position plus a starting pitcher from the club's synced
 * roster, so a player can start from a real team in one tap.
 */

import type { MLBPlayer } from '../types/contracts/index';
import { supabase } from './supabase.js';
import type { RosterSlot } from './roster-validation.js';
import fixtureRosters from '../fixtures/club-rosters.json' with { type: 'json' };

export interface Club {
  id: string;
  /** Name as stored in mlb_players.current_team */
  name: string;
  nickname: string;
  league: 'AL' | 'NL';
  division: 'East' | 'Central' | 'West';
  colors: [string, string];
}

export const CLUBS: Club[] = [
  { id: 'BAL', name: 'Baltimore Orioles', nickname: 'Orioles', league: 'AL', division: 'East', colors: ['#DF4601', '#000000'] },
  { id: 'BOS', name: 'Boston Red Sox', nickname: 'Red Sox', league: 'AL', division: 'East', colors: ['#BD3039', '#0C2340'] },
  { id: 'NYY', name: 'New York Yankees', nickname: 'Yankees', league: 'AL', division: 'East', colors: ['#0C2340', '#C4CED3'] },
  { id: 'TB', name: 'Tampa Bay Rays', nickname: 'Rays', league: 'AL', division: 'East', colors: ['#092C5C', '#8FBCE6'] },
  { id: 'TOR', name: 'Toronto Blue Jays', nickname: 'Blue Jays', league: 'AL', division: 'East', colors: ['#134A8E', '#E8291C'] },
  { id: 'CWS', name: 'Chicago White Sox', nickname: 'White Sox', league: 'AL', division: 'Central', colors: ['#27251F', '#C4CED4'] },
  { id: 'CLE', name: 'Cleveland Guardians', nickname: 'Guardians', league: 'AL', division: 'Central', colors: ['#00385D', '#E50022'] },
  { id: 'DET', name: 'Detroit Tigers', nickname: 'Tigers', league: 'AL', division: 'Central', colors: ['#0C2340', '#FA4616'] },
  { id: 'KC', name: 'Kansas City Royals', nickname: 'Royals', league: 'AL', division: 'Central', colors: ['#004687', '#BD9B60'] },
  { id: 'MIN', name: 'Minnesota Twins', nickname: 'Twins', league: 'AL', division: 'Central', colors: ['#002B5C', '#D31145'] },
  { id: 'HOU', name: 'Houston Astros', nickname: 'Astros', league: 'AL', division: 'West', colors: ['#002D62', '#EB6E1F'] },
  { id: 'LAA', name: 'Los Angeles Angels', nickname: 'Angels', league: 'AL', division: 'West', colors: ['#BA0021', '#003263'] },
  { id: 'ATH', name: 'Athletics', nickname: 'Athletics', league: 'AL', division: 'West', colors: ['#003831', '#EFB21E'] },
  { id: 'SEA', name: 'Seattle Mariners', nickname: 'Mariners', league: 'AL', division: 'West', colors: ['#0C2C56', '#005C5C'] },
  { id: 'TEX', name: 'Texas Rangers', nickname: 'Rangers', league: 'AL', division: 'West', colors: ['#003278', '#C0111F'] },
  { id: 'ATL', name: 'Atlanta Braves', nickname: 'Braves', league: 'NL', division: 'East', colors: ['#CE1141', '#13274F'] },
  { id: 'MIA', name: 'Miami Marlins', nickname: 'Marlins', league: 'NL', division: 'East', colors: ['#00A3E0', '#EF3340'] },
  { id: 'NYM', name: 'New York Mets', nickname: 'Mets', league: 'NL', division: 'East', colors: ['#002D72', '#FF5910'] },
  { id: 'PHI', name: 'Philadelphia Phillies', nickname: 'Phillies', league: 'NL', division: 'East', colors: ['#E81828', '#002D72'] },
  { id: 'WSH', name: 'Washington Nationals', nickname: 'Nationals', league: 'NL', division: 'East', colors: ['#AB0003', '#14225A'] },
  { id: 'CHC', name: 'Chicago Cubs', nickname: 'Cubs', league: 'NL', division: 'Central', colors: ['#0E3386', '#CC3433'] },
  { id: 'CIN', name: 'Cincinnati Reds', nickname: 'Reds', league: 'NL', division: 'Central', colors: ['#C6011F', '#000000'] },
  { id: 'MIL', name: 'Milwaukee Brewers', nickname: 'Brewers', league: 'NL', division: 'Central', colors: ['#12284B', '#FFC52F'] },
  { id: 'PIT', name: 'Pittsburgh Pirates', nickname: 'Pirates', league: 'NL', division: 'Central', colors: ['#27251F', '#FDB827'] },
  { id: 'STL', name: 'St. Louis Cardinals', nickname: 'Cardinals', league: 'NL', division: 'Central', colors: ['#C41E3A', '#0C2340'] },
  { id: 'AZ', name: 'Arizona Diamondbacks', nickname: 'D-backs', league: 'NL', division: 'West', colors: ['#A71930', '#E3D4AD'] },
  { id: 'COL', name: 'Colorado Rockies', nickname: 'Rockies', league: 'NL', division: 'West', colors: ['#333366', '#C4CED4'] },
  { id: 'LAD', name: 'Los Angeles Dodgers', nickname: 'Dodgers', league: 'NL', division: 'West', colors: ['#005A9C', '#EF3E42'] },
  { id: 'SD', name: 'San Diego Padres', nickname: 'Padres', league: 'NL', division: 'West', colors: ['#2F241D', '#FFC425'] },
  { id: 'SF', name: 'San Francisco Giants', nickname: 'Giants', league: 'NL', division: 'West', colors: ['#FD5A1E', '#27251F'] },
];

export function findClub(id: string): Club | undefined {
  const upper = id.toUpperCase();
  return CLUBS.find((club) => club.id === upper);
}

// ============================================
// LINEUP BUILDING
// ============================================

export interface LineupEntry {
  position: string;
  battingOrder: number | null;
  mlbPlayerId: number;
  name: string;
  primaryPosition: string;
  /** Short stat line for display, e.g. ".284 / 27 HR" or "3.12 ERA" */
  line: string;
}

/** Filled in order of scarcity, so a club's only catcher isn't used at DH. */
const FIELD_ORDER = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B'] as const;

/** Who can stand in when nobody plays the position. */
const FALLBACKS: Record<string, string[]> = {
  C: [],
  SS: ['2B', '3B', 'IF'],
  '2B': ['SS', '3B', 'IF'],
  '3B': ['SS', '2B', '1B', 'IF'],
  '1B': ['3B', 'DH', 'LF', 'RF', 'IF'],
  CF: ['LF', 'RF', 'OF'],
  LF: ['RF', 'CF', 'OF', 'DH'],
  RF: ['LF', 'CF', 'OF', 'DH'],
};

const PITCHER_POSITIONS = new Set(['SP', 'RP', 'P']);

function hitterScore(player: MLBPlayer): number {
  const stats = player.battingStats;
  if (!stats?.atBats) return 0;
  // Discount small samples so a 10-AB hot streak doesn't bat cleanup
  const sample = Math.min(1, 0.5 + stats.atBats / 300);
  return (stats.ops || 0) * sample;
}

function starterScore(player: MLBPlayer): number {
  const stats = player.pitchingStats;
  if (!stats?.inningsPitched) return -Infinity;
  const innings = inningsToNumber(stats.inningsPitched);
  // Starters first, then the lowest ERA, with workload as a tie-breaker
  const starter = (stats.gamesStarted || 0) >= 5 ? 100 : 0;
  return starter - (stats.era || 9) + Math.min(innings, 180) / 60;
}

/** "49.2" in baseball means 49 and 2/3 innings. */
export function inningsToNumber(innings: number | string): number {
  const value = typeof innings === 'string' ? parseFloat(innings) : innings;
  if (!Number.isFinite(value)) return 0;
  const whole = Math.trunc(value);
  const outs = Math.round((value - whole) * 10);
  return whole + outs / 3;
}

function statLine(player: MLBPlayer, asPitcher: boolean): string {
  if (asPitcher) {
    const p = player.pitchingStats;
    return p ? `${(p.era ?? 0).toFixed(2)} ERA · ${p.strikeouts ?? 0} K` : 'No stats';
  }
  const b = player.battingStats;
  if (!b) return 'No stats';
  const avg = (b.avg ?? 0).toFixed(3).replace(/^0/, '');
  return `${avg} · ${b.homeRuns ?? 0} HR`;
}

/**
 * Pick nine hitters and a starting pitcher from a club's roster.
 * Returns null when the roster can't field a team (no pitcher, or under nine
 * position players).
 */
export function buildClubLineup(players: MLBPlayer[]): LineupEntry[] | null {
  const hitters = players
    .filter((p) => !PITCHER_POSITIONS.has(p.primaryPosition))
    .sort((a, b) => hitterScore(b) - hitterScore(a));
  const pitchers = players
    .filter((p) => PITCHER_POSITIONS.has(p.primaryPosition) || p.primaryPosition === 'TWP')
    .sort((a, b) => starterScore(b) - starterScore(a));

  const starter = pitchers.find((p) => p.pitchingStats);
  if (!starter || hitters.length < 9) return null;

  const used = new Set<number>([starter.mlbId]);
  const take = (candidates: MLBPlayer[]) => {
    const pick = candidates.find((p) => !used.has(p.mlbId));
    if (pick) used.add(pick.mlbId);
    return pick;
  };

  const fielded: { position: string; player: MLBPlayer }[] = [];
  for (const position of FIELD_ORDER) {
    const pick =
      take(hitters.filter((p) => p.primaryPosition === position)) ??
      take(hitters.filter((p) => FALLBACKS[position].includes(p.primaryPosition))) ??
      (position === 'C' ? undefined : take(hitters));
    if (!pick) {
      // A club with no catcher still plays: use the best remaining hitter
      const anyone = take(hitters);
      if (!anyone) return null;
      fielded.push({ position, player: anyone });
    } else {
      fielded.push({ position, player: pick });
    }
  }
  const dh = take(hitters);
  if (!dh) return null;
  fielded.push({ position: 'DH', player: dh });

  // Best hitters bat first: they get the most plate appearances
  const order = [...fielded].sort((a, b) => hitterScore(b.player) - hitterScore(a.player));

  const lineup: LineupEntry[] = order.map(({ position, player }, index) => ({
    position,
    battingOrder: index + 1,
    mlbPlayerId: player.mlbId,
    name: player.fullName,
    primaryPosition: player.primaryPosition,
    line: statLine(player, false),
  }));
  lineup.push({
    position: 'SP',
    battingOrder: null,
    mlbPlayerId: starter.mlbId,
    name: starter.fullName,
    primaryPosition: starter.primaryPosition,
    line: statLine(starter, true),
  });
  return lineup;
}

export function lineupToRoster(lineup: LineupEntry[]): RosterSlot[] {
  return lineup.map(({ position, mlbPlayerId, battingOrder }) => ({
    position: position as RosterSlot['position'],
    mlbPlayerId,
    battingOrder,
  }));
}

// ============================================
// DATA ACCESS
// ============================================

/** Two real club rosters for running without a database (tests, e2e). */
const fixturePlayers = fixtureRosters as unknown as MLBPlayer[];

export async function getClubPlayers(club: Club): Promise<MLBPlayer[]> {
  if (!process.env.SUPABASE_URL) {
    return fixturePlayers.filter((p) => p.currentTeam === club.name);
  }
  const { players } = await supabase.getMLBPlayers({ team: club.name, limit: 100 });
  return players;
}

/** Players for a list of ids, used to hydrate CPU teams without a database. */
export function getFixturePlayer(mlbId: number): MLBPlayer | null {
  return fixturePlayers.find((p) => p.mlbId === mlbId) ?? null;
}

export async function getClubLineup(club: Club): Promise<LineupEntry[] | null> {
  return buildClubLineup(await getClubPlayers(club));
}
