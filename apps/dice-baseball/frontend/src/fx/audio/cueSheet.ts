/**
 * The brief behind every cue: when it fires, what it should feel like, how
 * long it may be, and a prompt for a sound-generation tool or a sound designer.
 * The FX Lab shows these next to each cue; docs/SOUND-CUE-SHEET.md is the same
 * list for reading (a unit test keeps the two in step).
 *
 * Every music cue is a public-domain tune or an original figure (GAME-FEEL §8).
 */

import type { CueId } from './cueIds';

export interface CueBrief {
  /** Where in the show it fires */
  when: string;
  /** What it must do for the player */
  brief: string;
  /** Target length */
  length: string;
  /** A starting prompt for generation */
  prompt: string;
}

export const CUE_SHEET: Record<CueId, CueBrief> = {
  'dice.rattle': {
    when: 'Every 95 ms while you hold Roll (louder the longer you hold).',
    brief: 'Two dice shaken in a leather cup. Short, dry, close. Must loop seamlessly as repeated grains.',
    length: '60–90 ms per grain',
    prompt: 'Two plastic dice rattling inside a leather dice cup, single short shake, close mic, dry, no room',
  },
  'dice.throw': {
    when: 'The moment you release Roll.',
    brief: 'The throw: a whoosh and the dice hitting felt. The start of the pull (beat 2).',
    length: '250–400 ms',
    prompt: 'Throwing two dice out of a cup onto a felt table, short whoosh then two soft clacks, close, dry',
  },
  'reel.tick': {
    when: 'Each face passing while the dice spin.',
    brief: 'A slot-reel tick: mechanical, bright, tiny. Heard dozens of times per roll, so it must not fatigue.',
    length: '15–30 ms',
    prompt: 'Single tiny mechanical ratchet tick, slot machine reel, bright plastic, very short, dry',
  },
  'reel.stop': {
    when: 'Each die locking onto its face.',
    brief: 'A firm, satisfying clunk with a little ring: the reel has stopped.',
    length: '80–150 ms',
    prompt: 'Slot machine reel stopping with a solid clunk and short metallic ring, punchy, dry',
  },
  'reel.tease': {
    when: 'When the second die slows down for a tease (near the big outcomes).',
    brief: 'A rising, slowing ratchet that says "wait for it". Builds suspense for 0.7–1.3 s.',
    length: '0.7–1.3 s',
    prompt: 'Slot machine reel slowing down with a rising tension riser, ratchet clicks getting further apart, suspenseful',
  },
  'total.pop': {
    when: 'The dice total appears. Pitched up the pentatonic ladder by the total.',
    brief: 'A bright pop/blip. Pitchable: it is played at different pitches for different totals.',
    length: '80–150 ms',
    prompt: 'Bright cartoon pop with a short bell tone, single note, game UI reward blip, clean',
  },
  'bat.crack': {
    when: 'Contact on singles, doubles, and line drives.',
    brief: 'The crack of a wooden bat on a ball. Sharp transient, a little body.',
    length: '150–300 ms',
    prompt: 'Wooden baseball bat hitting a baseball, sharp crack, outdoor stadium, short natural tail',
  },
  'bat.crackBig': {
    when: 'Contact on home runs, triples and near-miss deep flies.',
    brief: 'The no-doubter: a louder, fuller crack with a stadium echo off the stands.',
    length: '0.4–0.8 s',
    prompt: 'Powerful wooden bat crack on a home run swing, huge transient, echo off stadium stands, outdoors',
  },
  'bat.tock': {
    when: 'Contact on routine grounders and pop-ups.',
    brief: 'A dull, off-the-end contact: you know it is an out from the sound.',
    length: '100–200 ms',
    prompt: 'Baseball hit weakly off the end of a wooden bat, dull tock, short, outdoors',
  },
  'mitt.pop': {
    when: 'Catches: strike three, fly balls, throws to first.',
    brief: 'Ball into a leather mitt. Punchy pop.',
    length: '80–150 ms',
    prompt: 'Baseball smacking into a leather catcher mitt, loud pop, close, outdoors',
  },
  'ump.strike3': {
    when: 'Strikeouts, just after the mitt.',
    brief: 'An umpire barking the punch-out: "Steee-rike three!" or a wordless bark. Theatrical.',
    length: '0.5–0.9 s',
    prompt: 'Baseball umpire shouting strike three, theatrical bark, outdoor stadium ambience, single call',
  },
  'ump.safe': {
    when: 'Reserved: close plays at a base.',
    brief: 'An umpire calling "Safe!" with energy.',
    length: '0.4–0.7 s',
    prompt: 'Baseball umpire shouting safe, energetic, outdoor stadium, single call',
  },
  'ball.whoosh': {
    when: 'Fly balls and home runs leaving the bat.',
    brief: 'Air movement following the ball. Doppler-ish, rising then falling away.',
    length: '0.3–0.8 s',
    prompt: 'Baseball whooshing through the air away from the listener, airy, doppler fade, no wind noise',
  },
  'throw.zip': {
    when: 'The pitch, and fielder throws to first.',
    brief: 'A quick zip of a thrown ball. Light; it is the setup, not the payoff.',
    length: '100–200 ms',
    prompt: 'Fast baseball pitch zipping past, short airy zip, close',
  },
  'crowd.cheer': {
    when: 'Your singles, walks, and their routine outs.',
    brief: 'A healthy ballpark cheer: claps and whoops, quick swell and settle.',
    length: '1.5–2.5 s',
    prompt: 'Baseball stadium crowd cheering after a base hit, claps and whoops, quick swell then settle, 20k fans',
  },
  'crowd.roar': {
    when: 'Extra-base hits, home runs, big defensive escapes, the final out of a win.',
    brief: 'The roar: the whole park on its feet. Must feel bigger than a cheer, with a long tail.',
    length: '3–5 s',
    prompt: 'Huge baseball stadium crowd roaring after a home run, 40k fans on their feet, long sustained roar with whistles',
  },
  'crowd.groan': {
    when: 'Your outs and their hits. Kept short and soft (GAME-FEEL P9).',
    brief: 'A disappointed "awww". Not mocking. Short.',
    length: '0.8–1.5 s',
    prompt: 'Baseball crowd groaning in disappointment, short collective aww, home crowd, not booing',
  },
  'crowd.ohh': {
    when: 'Near misses: deep flies caught at the wall, the tease before a big result.',
    brief: 'The collective inhale: "Ohhh!" rising, then hanging. Pure anticipation.',
    length: '0.8–1.5 s',
    prompt: 'Baseball crowd rising ohhh as a deep fly ball heads to the wall, anticipation, held breath',
  },
  'crowd.letsGo': {
    when: 'When you wait on your turn for 7 s, and when your team comes up to bat.',
    brief: 'A "Let\'s go!" chant with the clap pattern clap-clap, clap-clap-clap.',
    length: '2.5–3.5 s',
    prompt: "Baseball stadium crowd chanting let's go followed by the clap-clap clap-clap-clap pattern, rhythmic, energetic",
  },
  'organ.playBall': {
    when: 'The first pitch of a game, under the "Play ball!" card.',
    brief: 'The doors open: a bright ballpark organ fanfare, three punchy chords and a climb to a big held major chord. Says "here we go", not "we won".',
    length: '2–2.5 s',
    prompt: 'Bright ballpark organ fanfare to start a baseball game, three punchy chords then a quick climb to a big sustained major chord, tonewheel organ, stadium reverb, original melody',
  },
  'organ.charge': {
    when: 'After home runs, and on your wind-up when the crowd meter is full.',
    brief: 'The ballpark "Charge!" bugle call on a tonewheel organ: G-C-E-G … E-G!, then the crowd shouts "Charge!". Public domain.',
    length: '2–3 s',
    prompt: 'Ballpark tonewheel organ playing the Charge bugle call fanfare, bright drawbars, rotary speaker, stadium reverb',
  },
  'organ.stab': {
    when: 'Doubles, inning-ending defensive outs.',
    brief: 'A short, bright organ chord hit. Celebration punctuation.',
    length: '0.4–0.8 s',
    prompt: 'Single bright tonewheel organ chord stab, major chord, stadium reverb, punchy',
  },
  'organ.walkup': {
    when: 'Walks, and the PA introducing your leadoff hitter.',
    brief: 'A jaunty 2-bar organ walk-up figure. Original, not a pop song.',
    length: '1.2–2 s',
    prompt: 'Jaunty ballpark organ walk-up riff, two bars, swing feel, tonewheel organ, stadium reverb, original melody',
  },
  'organ.climb': {
    when: 'A rally: three or more of your batters reach in a row.',
    brief: 'The rising chromatic climb that builds the crowd up. Tension, then release.',
    length: '1.5–2.5 s',
    prompt: 'Ballpark organ chromatic climbing riff building tension, rising scale, tonewheel, stadium reverb',
  },
  'organ.womp': {
    when: 'Their home run.',
    brief: 'A sad trombone-ish descending organ "womp-womp". Comic, never cruel.',
    length: '1–1.5 s',
    prompt: 'Ballpark organ descending sad womp womp, comic, short, tonewheel organ',
  },
  'organ.stretch': {
    when: 'The seventh-inning stretch bumper.',
    brief: 'The opening phrase of "Take Me Out to the Ball Game" (1908, public domain), waltz time.',
    length: '3–4 s',
    prompt: 'Ballpark tonewheel organ playing the opening of Take Me Out to the Ball Game, waltz, warm, stadium reverb',
  },
  'organ.inning': {
    when: 'Between half-innings (the bumper card).',
    brief: 'A short organ fill that says "change of sides". Light, transitional.',
    length: '1–2 s',
    prompt: 'Short ballpark organ fill between innings, light and bouncy, tonewheel, stadium reverb',
  },
  'organ.victory': {
    when: 'Walk-offs, grand slams and the win screen.',
    brief: 'A triumphant organ flourish ending on a big held chord.',
    length: '2.5–4 s',
    prompt: 'Triumphant ballpark organ victory flourish ending on a big sustained major chord, stadium reverb',
  },
  'horn.homer': {
    when: 'Your home run landing in the seats.',
    brief: 'The home-run horn: a big, brassy foghorn chord the whole park hears.',
    length: '1.5–2.5 s',
    prompt: 'Stadium home run horn, loud brassy foghorn chord blast, outdoor echo',
  },
  fireworks: {
    when: 'Home runs and walk-offs, just after the horn.',
    brief: 'Launch whistles, booms and crackle. Celebratory, spatial.',
    length: '2–3 s',
    prompt: 'Stadium fireworks after a home run, launch whistles, booms and crackles, outdoor, distant echo',
  },
  'chime.run': {
    when: 'Each run crossing the plate, stepping up the pentatonic ladder; a two-note ding when the dice show a pair.',
    brief: 'A coin-like reward chime. Pitchable: successive runs and rally runs step up a major pentatonic scale.',
    length: '0.3–0.6 s',
    prompt: 'Bright bell chime with a coin shimmer, single note, game reward sound, clean, pitchable',
  },
  'score.flip': {
    when: 'The scoreboard digit flipping as a run is added.',
    brief: 'A mechanical scoreboard flap. Small, tactile.',
    length: '80–150 ms',
    prompt: 'Mechanical flip scoreboard number card flipping, single flap, tactile',
  },
  'stamp.thud': {
    when: 'The outcome stamp landing on the screen.',
    brief: 'A rubber stamp hitting paper: a soft thud with a little paper slap. Louder for bigger tiers.',
    length: '100–200 ms',
    prompt: 'Rubber stamp pressed hard onto paper on a desk, soft thud with paper slap, close, dry',
  },
  heartbeat: {
    when: 'Tension level 3 (game on the line) while you are about to roll.',
    brief: 'A low, felt heartbeat: lub-dub. Under everything, not a jump scare.',
    length: '0.6–0.9 s',
    prompt: 'Low deep heartbeat, single lub-dub, cinematic tension, sub bass, dry',
  },
  'ui.tap': {
    when: 'The sound toggle and small UI taps.',
    brief: 'A tiny, soft tap. Confirms without calling attention.',
    length: '20–50 ms',
    prompt: 'Soft tiny UI tap click, wooden, very short',
  },
};
