import { describe, it, expect } from 'vitest';
import { buildClubLineup, CLUBS, findClub, inningsToNumber } from '../../services/clubs.js';
import { withPitchingRates } from '../../services/mlb-sync.js';
import { validateRoster, validateBattingOrder } from '../../services/roster-validation.js';
import { lineupToRoster } from '../../services/clubs.js';
import fixture from '../../fixtures/club-rosters.json' with { type: 'json' };
import type { MLBPlayer } from '../../types/contracts/index';

const players = fixture as unknown as MLBPlayer[];
const mariners = players.filter((p) => p.currentTeam === 'Seattle Mariners');

function hitter(mlbId: number, position: string, ops: number, atBats = 500): MLBPlayer {
  return {
    mlbId,
    fullName: `Hitter ${mlbId}`,
    firstName: 'H',
    lastName: String(mlbId),
    primaryPosition: position,
    battingStats: { ops, avg: 0.25, homeRuns: 10, atBats },
  };
}

function pitcher(mlbId: number, era: number, gamesStarted: number): MLBPlayer {
  return {
    mlbId,
    fullName: `Pitcher ${mlbId}`,
    firstName: 'P',
    lastName: String(mlbId),
    primaryPosition: 'SP',
    pitchingStats: { era, gamesStarted, inningsPitched: 150, strikeouts: 150 },
  };
}

describe('CLUBS', () => {
  it('lists all 30 clubs with unique ids', () => {
    expect(CLUBS).toHaveLength(30);
    expect(new Set(CLUBS.map((c) => c.id)).size).toBe(30);
    expect(findClub('sea')?.name).toBe('Seattle Mariners');
  });
});

describe('buildClubLineup', () => {
  it('fields a valid, game-ready team from a real roster', () => {
    const lineup = buildClubLineup(mariners)!;
    expect(lineup).not.toBeNull();
    const roster = lineupToRoster(lineup);
    expect(validateRoster(roster).errors).toEqual([]);
    expect(validateBattingOrder(roster).errors).toEqual([]);
    expect(new Set(roster.map((s) => s.mlbPlayerId)).size).toBe(10);
  });

  it('plays people at their own position when the club has one', () => {
    const lineup = buildClubLineup(mariners)!;
    const catcher = lineup.find((e) => e.position === 'C')!;
    expect(catcher.primaryPosition).toBe('C');
  });

  it('bats the best hitters first and starts the best starter', () => {
    const roster = [
      hitter(1, 'C', 0.7),
      hitter(2, '1B', 0.95),
      hitter(3, '2B', 0.72),
      hitter(4, '3B', 0.8),
      hitter(5, 'SS', 0.75),
      hitter(6, 'LF', 0.71),
      hitter(7, 'CF', 0.78),
      hitter(8, 'RF', 0.9),
      hitter(9, 'DH', 0.85),
      pitcher(20, 2.5, 30),
      pitcher(21, 1.5, 0), // great reliever, not a starter
    ];
    const lineup = buildClubLineup(roster)!;
    expect(lineup.slice(0, 3).map((e) => e.mlbPlayerId)).toEqual([2, 8, 9]);
    expect(lineup.find((e) => e.position === 'SP')!.mlbPlayerId).toBe(20);
  });

  it('discounts small samples', () => {
    const roster = [
      hitter(1, 'C', 0.7),
      hitter(2, '1B', 1.4, 12), // hot September call-up
      hitter(3, '1B', 0.8),
      hitter(4, '2B', 0.7),
      hitter(5, '3B', 0.7),
      hitter(6, 'SS', 0.7),
      hitter(7, 'LF', 0.7),
      hitter(8, 'CF', 0.7),
      hitter(9, 'RF', 0.7),
      pitcher(20, 3, 30),
    ];
    const lineup = buildClubLineup(roster)!;
    expect(lineup.find((e) => e.position === '1B')!.mlbPlayerId).toBe(3);
  });

  it('returns null when the club cannot field nine hitters and a pitcher', () => {
    expect(buildClubLineup([hitter(1, 'C', 0.7), pitcher(2, 3, 20)])).toBeNull();
    expect(buildClubLineup(Array.from({ length: 9 }, (_, i) => hitter(i + 1, 'LF', 0.7)))).toBeNull();
  });
});

describe('pitching rates', () => {
  it('reads baseball innings notation', () => {
    expect(inningsToNumber('49.2')).toBeCloseTo(49.667, 2);
    expect(inningsToNumber(150)).toBe(150);
  });

  it('derives per-9 rates stored as 0', () => {
    const rated = withPitchingRates({ inningsPitched: 90, strikeouts: 100, walks: 30, homeRuns: 10, kPer9: 0, bbPer9: 0, hrPer9: 0 });
    expect(rated.kPer9).toBe(10);
    expect(rated.bbPer9).toBe(3);
    expect(rated.hrPer9).toBe(1);
  });

  it('keeps rates that are already present', () => {
    expect(withPitchingRates({ inningsPitched: 90, strikeouts: 100, kPer9: 8.5 }).kPer9).toBe(8.5);
  });
});
