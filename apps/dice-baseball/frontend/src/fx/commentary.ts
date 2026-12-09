/**
 * The booth: a written call for every play, and a short spoken line for the
 * highlights (GAME-FEEL R5). Lines are picked with a seed so a replayed game
 * reads the same.
 */

import type { OutcomeType } from '../types';
import type { MomentTag, Perspective } from './types';

export type Zone = 'left' | 'center' | 'right';

export interface CallContext {
  outcome: OutcomeType;
  batter: string;
  pitcher: string;
  runs: number;
  tags: MomentTag[];
  perspective: Perspective;
  zone: Zone;
  /** Batting team's name, for walk-offs and rallies */
  battingTeam: string;
  seed: number;
}

export function pick<T>(options: readonly T[], seed: number): T {
  return options[Math.abs(Math.floor(seed)) % options.length];
}

/** "Aaron Judge" → "Judge"; keeps suffixed names readable ("Chisholm Jr." → "Chisholm") */
export function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name.trim();
  const last = parts[parts.length - 1];
  return /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(last) ? parts[parts.length - 2] : last;
}

const ZONE_WORDS: Record<Zone, string> = { left: 'left', center: 'center', right: 'right' };

function runsText(runs: number): string {
  if (runs <= 0) return '';
  return runs === 1 ? ' A run scores.' : ` ${runs} runs score.`;
}

/** The written play-by-play line for the log */
export function playCall(ctx: CallContext): string {
  const { outcome, batter, pitcher, runs, tags, zone, seed } = ctx;
  const z = ZONE_WORDS[zone];
  const has = (tag: MomentTag) => tags.includes(tag);

  switch (outcome) {
    case 'homeRun': {
      if (has('grandSlam')) return `GRAND SLAM! ${batter} clears the bases with a blast to ${z}!`;
      if (has('walkOff')) return `${batter} ends it! A walk-off home run to ${z}!`;
      const what = runs === 1 ? 'a solo shot' : `a ${runs}-run homer`;
      return pick(
        [`${batter} crushes ${what} to ${z}!`, `${batter} launches ${what} deep to ${z}!`, `${batter} goes yard: ${what} to ${z}!`],
        seed
      );
    }
    case 'triple':
      return `${batter} rips one into the ${z} field corner and legs out a triple!${runsText(runs)}`;
    case 'double':
      return pick(
        [`${batter} drives a double into the ${z}-${zone === 'center' ? 'field' : 'center'} gap!`, `${batter} doubles down the ${z} field line!`],
        seed
      ) + runsText(runs);
    case 'single':
      return pick(
        [`${batter} lines a single to ${z}.`, `${batter} pokes one through the infield.`, `Base hit, ${batter}, into ${z} field.`],
        seed
      ) + runsText(runs);
    case 'walk':
      return runs > 0
        ? `${pitcher} walks ${batter} with the bases loaded. A run is forced in.`
        : pick([`${batter} works a walk.`, `Ball four. ${batter} takes first.`], seed);
    case 'strikeout':
      return pick(
        [`${pitcher} gets ${batter} swinging. Strike three!`, `${batter} is caught looking. ${pitcher} rings him up.`, `${pitcher} blows it by ${batter}. K!`],
        seed
      );
    case 'groundOut':
      if (has('nearMiss')) return `${batter} smokes one, but a diving stop robs him. Out at first.`;
      return pick([`${batter} grounds out to short.`, `${batter} bounces one to second. Out at first.`, `${batter} rolls over on one. Easy out.`], seed);
    case 'flyOut':
      if (has('nearMiss')) return `${batter} drives one deep to ${z}... caught at the wall!`;
      return pick([`${batter} flies out to ${z}.`, `${batter} lifts a can of corn to ${z}.`, `${batter} pops one up. Caught.`], seed);
    default:
      return `${batter} bats.`;
  }
}

/** A line of colour from the booth, after the call */
export function boothColor(ctx: CallContext): string | null {
  const has = (tag: MomentTag) => ctx.tags.includes(tag);
  const { seed } = ctx;
  if (has('walkOff')) return `Ballgame! The ${ctx.battingTeam} walk it off!`;
  if (has('grandSlam')) return 'Four runs with one swing. You will not see a bigger hit.';
  if (has('goAhead')) return pick(['And that puts them in front!', 'The go-ahead run is home!'], seed);
  if (has('tying')) return pick(['And we are all square!', 'Tie ballgame!'], seed);
  if (has('twoOutRbi')) return 'Two-out hitting. That is how you win games.';
  if (has('escape')) return pick(['He wriggles out of it!', 'What an escape. They leave them stranded.'], seed);
  if (has('nearMiss')) return pick(['Oh, so close!', 'A few feet from a big hit.'], seed);
  if (has('luckyBreak')) return 'Sometimes the bounces go your way.';
  if (has('rally')) return pick(['The line keeps moving!', 'They are putting something together here.'], seed);
  if (has('punchout')) return pick(['Nasty stuff.', 'He had no chance on that one.'], seed);
  return null;
}

/**
 * The spoken line, or null when the voice should stay quiet (GAME-FEEL R5:
 * highlights only). Short, punchy, last names.
 */
export function voiceCall(ctx: CallContext, tier: number, good: boolean): string | null {
  const name = lastName(ctx.batter);
  const has = (tag: MomentTag) => ctx.tags.includes(tag);
  const { seed, outcome } = ctx;

  if (has('walkOff')) {
    return outcome === 'homeRun'
      ? `Swing and a drive, deep ${ctx.zone}... that ball is gone! ${name} walks it off!`
      : `${name} comes through! The ${ctx.battingTeam} win it!`;
  }
  if (has('grandSlam')) return `Swing and a drive... way back... GRAND SLAM! ${name}!`;
  if (outcome === 'homeRun') {
    return pick(
      [`Swing and a drive, deep ${ctx.zone}... that ball is outta here!`, `${name} hits it high... it is... GONE!`, `Get up, get up, gone! ${name}!`],
      seed
    );
  }
  if (has('nearMiss') && ctx.perspective === 'offense') {
    return outcome === 'flyOut' ? 'Back, back, at the wall... caught! Robbed!' : 'Hard hit... diving stop! What a play!';
  }
  if (outcome === 'triple') return `Into the corner! ${name} is going for three!`;
  if (outcome === 'double' && tier >= 2) return pick([`Into the gap! ${name} into second!`, `Down the line, that's extra bases for ${name}!`], seed);
  if (has('goAhead') && good) return `${name} puts them in front!`;
  if (has('tying') && good) return `${name} ties it up!`;
  if (has('escape')) return 'And he gets out of the jam!';
  if (has('punchout') && tier >= 2) return 'Strike three! Rung up!';
  return null;
}

/** Walk-up line for the PA announcer */
export function walkUpCall(batter: string, hot: string | null): string {
  return hot ? `Now batting... ${batter}. ${hot}.` : `Now batting... ${batter}.`;
}
