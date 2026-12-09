/**
 * Every sound the game makes, by stable ID. The ID is the contract: the
 * director schedules IDs, the engine plays whatever is behind them (a
 * synthesized placeholder today, a produced file later). See
 * docs/SOUND-CUE-SHEET.md for the brief behind each one.
 */

export const CUE_IDS = [
  // Dice
  'dice.rattle',
  'dice.throw',
  'reel.tick',
  'reel.stop',
  'reel.tease',
  'total.pop',
  // Contact
  'bat.crack',
  'bat.crackBig',
  'bat.tock',
  'mitt.pop',
  'ump.strike3',
  'ump.safe',
  'ball.whoosh',
  'throw.zip',
  // Crowd
  'crowd.cheer',
  'crowd.roar',
  'crowd.groan',
  'crowd.ohh',
  'crowd.letsGo',
  // Organ
  'organ.playBall',
  'organ.charge',
  'organ.stab',
  'organ.walkup',
  'organ.climb',
  'organ.womp',
  'organ.stretch',
  'organ.inning',
  'organ.victory',
  // Big moments
  'horn.homer',
  'fireworks',
  // Pay-out
  'chime.run',
  'score.flip',
  'stamp.thud',
  'heartbeat',
  // UI
  'ui.tap',
] as const;

export type CueId = (typeof CUE_IDS)[number];
