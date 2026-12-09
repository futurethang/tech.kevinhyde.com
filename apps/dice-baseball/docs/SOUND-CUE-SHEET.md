# Sound Cue Sheet

Every sound in Dice Baseball, by cue ID. Each one plays a synthesized
placeholder today (`frontend/src/fx/audio/cues.ts`). This sheet is the brief
for replacing them with produced sound: where the cue fires, what it must do
for the player, how long it may be, and a starting prompt for a sound
generation tool or a sound designer.

The principles behind the cues are in [GAME-FEEL.md](./GAME-FEEL.md) §8. Audition
any cue, in context or alone, in the FX Lab at `/lab`.

> The entries below are generated from `frontend/src/fx/audio/cueSheet.ts`,
> which the FX Lab also shows. Edit that file, then update this sheet; a unit
> test fails when a cue is missing here.

## Replacing a placeholder

1. Export the sound as `.mp3` or `.ogg` (mono is fine for everything but the
   crowd and fireworks), peak at about −1 dBFS, with no silence at the start:
   the director times cues to the millisecond.
2. Put it in `frontend/public/sfx/`.
3. Map it in `SAMPLE_OVERRIDES` in `frontend/src/fx/audio/cues.ts`, e.g.
   `'bat.crack': 'sfx/bat-crack.mp3'`.

Nothing else changes: the director still schedules the same ID at the same
moment, at the gain it chooses, through the same bus (sfx, crowd or music),
with ducking and the sound setting applied. Cues the director pitches
(`total.pop`, `chime.run`) are played at `playbackRate` 2^(semitones/12),
so record them at a neutral pitch, ideally C or G.

## Rules for every sound

- **Tunes.** Public domain or original only: "Charge!", "Take Me Out to the
  Ball Game" (1908), the "Let's go" clap. No modern walk-up songs, no
  recognizable stadium jingles.
- **Short, then long.** Contact and UI sounds are dry and short. Crowd and organ
  carry the room (the engine adds a stadium reverb send).
- **Losses are short and kind.** Groans and the womp are comic, never mocking
  (GAME-FEEL P9).
- **Nothing harsh at the top.** Many cues stack in a big moment; the engine
  compresses the mix, so keep transients clean and avoid sustained energy above
  8 kHz.

## Dice and reels

### `dice.rattle`

- **When:** Every 95 ms while you hold Roll (louder the longer you hold).
- **Brief:** Two dice shaken in a leather cup. Short, dry, close. Must loop seamlessly as repeated grains.
- **Length:** 60–90 ms per grain
- **Prompt:** "Two plastic dice rattling inside a leather dice cup, single short shake, close mic, dry, no room"

### `dice.throw`

- **When:** The moment you release Roll.
- **Brief:** The throw: a whoosh and the dice hitting felt. The start of the pull (beat 2).
- **Length:** 250–400 ms
- **Prompt:** "Throwing two dice out of a cup onto a felt table, short whoosh then two soft clacks, close, dry"

### `reel.tick`

- **When:** Each face passing while the dice spin.
- **Brief:** A slot-reel tick: mechanical, bright, tiny. Heard dozens of times per roll, so it must not fatigue.
- **Length:** 15–30 ms
- **Prompt:** "Single tiny mechanical ratchet tick, slot machine reel, bright plastic, very short, dry"

### `reel.stop`

- **When:** Each die locking onto its face.
- **Brief:** A firm, satisfying clunk with a little ring: the reel has stopped.
- **Length:** 80–150 ms
- **Prompt:** "Slot machine reel stopping with a solid clunk and short metallic ring, punchy, dry"

### `reel.tease`

- **When:** When the second die slows down for a tease (near the big outcomes).
- **Brief:** A rising, slowing ratchet that says "wait for it". Builds suspense for 0.7–1.3 s.
- **Length:** 0.7–1.3 s
- **Prompt:** "Slot machine reel slowing down with a rising tension riser, ratchet clicks getting further apart, suspenseful"

### `total.pop`

- **When:** The dice total appears. Pitched up the pentatonic ladder by the total.
- **Brief:** A bright pop/blip. Pitchable: it is played at different pitches for different totals.
- **Length:** 80–150 ms
- **Prompt:** "Bright cartoon pop with a short bell tone, single note, game UI reward blip, clean"

## Contact

### `bat.crack`

- **When:** Contact on singles, doubles, and line drives.
- **Brief:** The crack of a wooden bat on a ball. Sharp transient, a little body.
- **Length:** 150–300 ms
- **Prompt:** "Wooden baseball bat hitting a baseball, sharp crack, outdoor stadium, short natural tail"

### `bat.crackBig`

- **When:** Contact on home runs, triples and near-miss deep flies.
- **Brief:** The no-doubter: a louder, fuller crack with a stadium echo off the stands.
- **Length:** 0.4–0.8 s
- **Prompt:** "Powerful wooden bat crack on a home run swing, huge transient, echo off stadium stands, outdoors"

### `bat.tock`

- **When:** Contact on routine grounders and pop-ups.
- **Brief:** A dull, off-the-end contact: you know it is an out from the sound.
- **Length:** 100–200 ms
- **Prompt:** "Baseball hit weakly off the end of a wooden bat, dull tock, short, outdoors"

### `mitt.pop`

- **When:** Catches: strike three, fly balls, throws to first.
- **Brief:** Ball into a leather mitt. Punchy pop.
- **Length:** 80–150 ms
- **Prompt:** "Baseball smacking into a leather catcher mitt, loud pop, close, outdoors"

### `ump.strike3`

- **When:** Strikeouts, just after the mitt.
- **Brief:** An umpire barking the punch-out: "Steee-rike three!" or a wordless bark. Theatrical.
- **Length:** 0.5–0.9 s
- **Prompt:** "Baseball umpire shouting strike three, theatrical bark, outdoor stadium ambience, single call"

### `ump.safe`

- **When:** Reserved: close plays at a base.
- **Brief:** An umpire calling "Safe!" with energy.
- **Length:** 0.4–0.7 s
- **Prompt:** "Baseball umpire shouting safe, energetic, outdoor stadium, single call"

### `ball.whoosh`

- **When:** Fly balls and home runs leaving the bat.
- **Brief:** Air movement following the ball. Doppler-ish, rising then falling away.
- **Length:** 0.3–0.8 s
- **Prompt:** "Baseball whooshing through the air away from the listener, airy, doppler fade, no wind noise"

### `throw.zip`

- **When:** The pitch, and fielder throws to first.
- **Brief:** A quick zip of a thrown ball. Light; it is the setup, not the payoff.
- **Length:** 100–200 ms
- **Prompt:** "Fast baseball pitch zipping past, short airy zip, close"

## Crowd

### `crowd.cheer`

- **When:** Your singles, walks, and their routine outs.
- **Brief:** A healthy ballpark cheer: claps and whoops, quick swell and settle.
- **Length:** 1.5–2.5 s
- **Prompt:** "Baseball stadium crowd cheering after a base hit, claps and whoops, quick swell then settle, 20k fans"

### `crowd.roar`

- **When:** Extra-base hits, home runs, big defensive escapes, the final out of a win.
- **Brief:** The roar: the whole park on its feet. Must feel bigger than a cheer, with a long tail.
- **Length:** 3–5 s
- **Prompt:** "Huge baseball stadium crowd roaring after a home run, 40k fans on their feet, long sustained roar with whistles"

### `crowd.groan`

- **When:** Your outs and their hits. Kept short and soft (GAME-FEEL P9).
- **Brief:** A disappointed "awww". Not mocking. Short.
- **Length:** 0.8–1.5 s
- **Prompt:** "Baseball crowd groaning in disappointment, short collective aww, home crowd, not booing"

### `crowd.ohh`

- **When:** Near misses: deep flies caught at the wall, the tease before a big result.
- **Brief:** The collective inhale: "Ohhh!" rising, then hanging. Pure anticipation.
- **Length:** 0.8–1.5 s
- **Prompt:** "Baseball crowd rising ohhh as a deep fly ball heads to the wall, anticipation, held breath"

### `crowd.letsGo`

- **When:** When you wait on your turn for 7 s, and when your team comes up to bat.
- **Brief:** A "Let's go!" chant with the clap pattern clap-clap, clap-clap-clap.
- **Length:** 2.5–3.5 s
- **Prompt:** "Baseball stadium crowd chanting let's go followed by the clap-clap clap-clap-clap pattern, rhythmic, energetic"

## Organ

### `organ.playBall`

- **When:** The first pitch of a game, under the "Play ball!" card.
- **Brief:** The doors open: a bright ballpark organ fanfare, three punchy chords and a climb to a big held major chord. Says "here we go", not "we won".
- **Length:** 2–2.5 s
- **Prompt:** "Bright ballpark organ fanfare to start a baseball game, three punchy chords then a quick climb to a big sustained major chord, tonewheel organ, stadium reverb, original melody"

### `organ.charge`

- **When:** After home runs, and on your wind-up when the crowd meter is full.
- **Brief:** The ballpark "Charge!" bugle call on a tonewheel organ: G-C-E-G … E-G!, then the crowd shouts "Charge!". Public domain.
- **Length:** 2–3 s
- **Prompt:** "Ballpark tonewheel organ playing the Charge bugle call fanfare, bright drawbars, rotary speaker, stadium reverb"

### `organ.stab`

- **When:** Doubles, inning-ending defensive outs.
- **Brief:** A short, bright organ chord hit. Celebration punctuation.
- **Length:** 0.4–0.8 s
- **Prompt:** "Single bright tonewheel organ chord stab, major chord, stadium reverb, punchy"

### `organ.walkup`

- **When:** Walks, and the PA introducing your leadoff hitter.
- **Brief:** A jaunty 2-bar organ walk-up figure. Original, not a pop song.
- **Length:** 1.2–2 s
- **Prompt:** "Jaunty ballpark organ walk-up riff, two bars, swing feel, tonewheel organ, stadium reverb, original melody"

### `organ.climb`

- **When:** A rally: three or more of your batters reach in a row.
- **Brief:** The rising chromatic climb that builds the crowd up. Tension, then release.
- **Length:** 1.5–2.5 s
- **Prompt:** "Ballpark organ chromatic climbing riff building tension, rising scale, tonewheel, stadium reverb"

### `organ.womp`

- **When:** Their home run.
- **Brief:** A sad trombone-ish descending organ "womp-womp". Comic, never cruel.
- **Length:** 1–1.5 s
- **Prompt:** "Ballpark organ descending sad womp womp, comic, short, tonewheel organ"

### `organ.stretch`

- **When:** The seventh-inning stretch bumper.
- **Brief:** The opening phrase of "Take Me Out to the Ball Game" (1908, public domain), waltz time.
- **Length:** 3–4 s
- **Prompt:** "Ballpark tonewheel organ playing the opening of Take Me Out to the Ball Game, waltz, warm, stadium reverb"

### `organ.inning`

- **When:** Between half-innings (the bumper card).
- **Brief:** A short organ fill that says "change of sides". Light, transitional.
- **Length:** 1–2 s
- **Prompt:** "Short ballpark organ fill between innings, light and bouncy, tonewheel, stadium reverb"

### `organ.victory`

- **When:** Walk-offs, grand slams and the win screen.
- **Brief:** A triumphant organ flourish ending on a big held chord.
- **Length:** 2.5–4 s
- **Prompt:** "Triumphant ballpark organ victory flourish ending on a big sustained major chord, stadium reverb"

## Big moments

### `horn.homer`

- **When:** Your home run landing in the seats.
- **Brief:** The home-run horn: a big, brassy foghorn chord the whole park hears.
- **Length:** 1.5–2.5 s
- **Prompt:** "Stadium home run horn, loud brassy foghorn chord blast, outdoor echo"

### `fireworks`

- **When:** Home runs and walk-offs, just after the horn.
- **Brief:** Launch whistles, booms and crackle. Celebratory, spatial.
- **Length:** 2–3 s
- **Prompt:** "Stadium fireworks after a home run, launch whistles, booms and crackles, outdoor, distant echo"

## Pay-out

### `chime.run`

- **When:** Each run crossing the plate, stepping up the pentatonic ladder; a two-note ding when the dice show a pair.
- **Brief:** A coin-like reward chime. Pitchable: successive runs and rally runs step up a major pentatonic scale.
- **Length:** 0.3–0.6 s
- **Prompt:** "Bright bell chime with a coin shimmer, single note, game reward sound, clean, pitchable"

### `score.flip`

- **When:** The scoreboard digit flipping as a run is added.
- **Brief:** A mechanical scoreboard flap. Small, tactile.
- **Length:** 80–150 ms
- **Prompt:** "Mechanical flip scoreboard number card flipping, single flap, tactile"

### `stamp.thud`

- **When:** The outcome stamp landing on the screen.
- **Brief:** A rubber stamp hitting paper: a soft thud with a little paper slap. Louder for bigger tiers.
- **Length:** 100–200 ms
- **Prompt:** "Rubber stamp pressed hard onto paper on a desk, soft thud with paper slap, close, dry"

### `heartbeat`

- **When:** Tension level 3 (game on the line) while you are about to roll.
- **Brief:** A low, felt heartbeat: lub-dub. Under everything, not a jump scare.
- **Length:** 0.6–0.9 s
- **Prompt:** "Low deep heartbeat, single lub-dub, cinematic tension, sub bass, dry"

## UI

### `ui.tap`

- **When:** The sound toggle and small UI taps.
- **Brief:** A tiny, soft tap. Confirms without calling attention.
- **Length:** 20–50 ms
- **Prompt:** "Soft tiny UI tap click, wooden, very short"
