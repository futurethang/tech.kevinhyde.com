# Game Feel: Interaction Design Principles

The source of truth for how a roll should *feel* in Dice Baseball. Read this
before you touch the game screen, the dice, the sounds or the celebrations, and
add to the decision log at the bottom when you change one of the rules.

The goal: **every roll is a pull on a slot machine at a ballpark.** It winds up,
it spins, it stops with a tease, it pays out with noise and colour, and it
leaves you wanting to roll again. It does that whatever the result is, because
about 69% of at-bats are outs.

The code that carries these rules out:

| Concern | Where |
| --- | --- |
| Plans the show for a play: tier, story tags, tease, ball flight, runner paths, cues, voice | `frontend/src/fx/director.ts` (pure, unit tested) |
| Tension ladder before a roll | `frontend/src/fx/tension.ts` |
| Runner paths | `frontend/src/fx/bases.ts` |
| Play-by-play and booth lines | `frontend/src/fx/commentary.ts` |
| Runs the timeline, holds what the screen shows | `frontend/src/fx/showStore.ts` |
| Audio engine, synthesized placeholder cues, organ, crowd | `frontend/src/fx/audio/` |
| Announcer voice (speech synthesis placeholder) | `frontend/src/fx/voice.ts` |
| Haptics | `frontend/src/fx/haptics.ts` |
| Dice reels, stage, celebration layer, field FX, bumpers | `frontend/src/components/game/` |
| Audition every cue and scenario | `/lab` route (`frontend/src/pages/Lab.tsx`) |
| Cue-by-cue sound brief and generation prompts | `docs/SOUND-CUE-SHEET.md` |

---

## 1. The pull: five beats for every roll

Every at-bat, whoever rolls it, runs the same five beats. Only their length and
loudness change.

| Beat | What happens | Your roll | Their roll |
| --- | --- | --- | --- |
| **1. Wind-up** | Press and hold Roll: the dice rattle in the cup, the button sinks, haptic ticks. A tap gets a short automatic wind-up. | You control it | Skipped |
| **2. Spin** | The dice are thrown onto the field and become slot reels. The crowd leans in. The spin lasts at least as long as the network call, so latency is never seen as a stall. | ≥ 650 ms | ≥ 350 ms, in the dock |
| **3. Stop** | Die one locks with a clunk. Die two locks a beat later, or **teases**: it slows down, a whine rises, the crowd goes "ooo". The total stamps. A pair gets a callout and a ding: "Snake eyes!", "Boxcars!", "Doubles!". | Full tease | Rare tease |
| **4. Reveal** | The outcome lands on the field: ball flight, runners, stamp, sound, particles, all scaled by tier. | Full show | Highlight cut |
| **5. Pay-out & settle** | Runs fly to the scoreboard one at a time, each with a rising chime, and the numbers flip. Meters move. The next batter walks up. The Roll button breathes. | | |

**The opener.** Before the first pitch of a game, the stage gets its own
moment: a "★ Play ball! ★" card billing the visitors at the home side, an
organ fanfare (`organ.playBall`), the call, and a cheer. It holds the field like
a show, so the CPU (or a play that arrives from the other phone) waits until it
clears, and a tap on the field skips it. A game picked up mid-way gets no
opener.

**Rules**

- **P1. Never dead air.** From the press to the settle, something moves or
  sounds every 150 ms or less.
- **P2. Latency hides inside anticipation.** The spin starts on release, not
  when the server answers. A slow response just means a longer spin. A fast one
  waits for the minimum spin, so the rhythm stays steady.
- **P3. One thing is biggest.** While the dice spin they are the hero (centre
  stage, big). When they stop they get out of the way: they drop to the dock
  and the field takes over. The last play's stamp leaves as the dice are
  thrown; the play-by-play keeps the memory.
- **P4. The next pull is always one thumb away.** Roll stays in the thumb zone,
  and as soon as the show settles it breathes to invite the next roll. If it's
  your turn and nothing happens for a few seconds, the crowd starts a "Let's
  go!" clap and the dice wiggle. The motion is on the button's printed plate,
  never its hit box: the target stays exactly where the thumb left it.

## 2. Reward tiers

Celebration scales with how much a play matters to **you**, the person holding
the phone. There are five tiers. Everything that celebrates (sound layers,
confetti, shake, flash, stamp size, voice, duration) is keyed to the tier, so
the ladder stays consistent.

| Tier | Name | Base plays (your at-bat) | Feel |
| --- | --- | --- | --- |
| 0 | Routine | Outs | Crisp and expressive, never silent; done in ~1.4 s |
| 1 | On base | Walk, single | Bell, cheer, runner hustle, a handful of confetti |
| 2 | Extra bases | Double, triple | Bat crack, roar swell, organ stab, light press slip, starburst |
| 3 | Jackpot | Home run | Horn, fireworks, flash, heavy press slip, "GONE!", long roar |
| 4 | Legendary | Grand slam, walk-off | Takes over the screen; everything at once; the most time on screen |

**Escalators** each add one tier:

- 2+ runs on the play
- Go-ahead run, lead change, or tying run
- Two-out RBI
- On defense: ending the inning, stranding runners in scoring position (an
  "escape"), a 1-2-3 inning, a diving stop or catch at the wall

Escalators add **at most +1**, or **+2 when the game is late and close** (7th
inning or later, margin of 2 runs or fewer). Late innings should feel bigger.
Escalation alone tops out at tier 3.

**Tier 4 is reserved**: a grand slam, any walk-off, or a home run that ties
the game or takes the lead late and close. Nothing else gets there, so the top
of the ladder stays rare.

- **P5. Rarity earns time.** Tier 0 is over in about 1.4 s; tier 4 gets about
  4.5 s. Common plays stay snappy so the rare ones feel huge.
- **P6. Differentiate the routine.** The three kinds of out look and sound
  different: the K has the umpire bark and the mitt pop, the grounder has the
  dull tock and the throw to first, the fly ball has the high pop-up and the
  catch. Repetition is what makes a slot machine feel dead.
- **P7. Escalate, don't repeat.** A rally's chimes climb a pentatonic ladder
  (C D E G A, then up an octave) with each batter who reaches base, and so do
  runs in a single play. The fifth thing in a row should sound bigger than the
  first.

## 3. Perspective: the crowd is on your side

The ballpark is the viewer's home park. Every play is read from the viewer's
side.

- **Your at-bat**: hits are wins, outs are losses.
- **Their at-bat**: **outs are wins for you.** A strikeout by your pitcher gets
  a roar and "PUNCH OUT!". Ending their inning with runners on is an
  "ESCAPE!". Their hits get a groan, a muted stamp in their ink, no confetti,
  and a quick cut.

This doubles the reward chances: in the CPU's half about 69% of rolls are good
news for you.

- **P8. Celebrate from the viewer's chair.** Good-for-you plays get
  celebration; bad-for-you plays get gravity (groan, dull thud, short).
  Bad-for-you plays still escalate in *gravity*: a CPU grand slam should hurt.
- **P9. Losses are short.** A bad-for-you play never gets more screen time
  than the same play would get as a win.
- In two-player games each phone plays its own crowd, so both players hear a
  home crowd.

## 4. Anticipation and the tension ladder

Before every roll the screen shows what's at stake, the way a slot machine
shows the jackpot.

| Level | When | Signals |
| --- | --- | --- |
| 0 Calm | Bases empty, early | Murmur |
| 1 Building | A runner on | Crowd up a notch; "RUNNER ON" |
| 2 Pressure | Runner in scoring position, or 2 outs with runners on | "RUNNERS IN SCORING POSITION"; brighter crowd; the Roll button glows |
| 3 Peak | Bases loaded; or late and close with the tying or winning run on base or at the plate; or a walk-off chance | "BASES LOADED · GRAND SLAM WATCH", "WALK-OFF CHANCE", "TYING RUN AT THE PLATE"; heartbeat; Roll pulses hot |

An **"up to +N"** chip shows the most runs one swing could bring in (runners
plus one). When the viewer is in the field it reads **"N could score"**
instead: the same stakes, from the dugout you're sitting in.

- **P10. Show the jackpot before the pull.** Tension is announced *before* the
  roll, not explained after it.

## 5. The tease and the near miss

Like a slot reel, the second die can slow down and tease before it locks.

- The tease is **decided once the result is known**, like a real slot machine.
  It's likely on big outcomes (home run always, triple and double usually) and
  sometimes on outs, so a tease is a promise that usually, but not always,
  pays.
- **Near miss**: a high roll (total 10 or more) that still ends in an out is
  framed as one: "ROBBED AT THE WALL!", "DIVING STOP!", with a crowd "OHHH!".
  It's honest: high dice really do push the odds toward a hit.
- **Lucky break**: a low roll (total 4 or less) that ends in a hit is
  "LUCKY BOUNCE!".

- **P11. A loss can feel like an almost.** Near misses turn the most common
  losses into stories.

## 6. Honesty rules (non-negotiable)

The juice exaggerates feelings. It never lies about facts.

- **H1.** The faces the dice land on are the server's dice. A tease never shows
  a different "final" face.
- **H2.** The outcome, runs and outs on screen are the server's.
  Presentation only changes *when* they appear, never *what* they are. When a
  show finishes or is skipped, the screen snaps to the authoritative state.
- **H3.** No fake skill. Holding to shake is a ritual; nothing says or implies
  it changes the result. No power meter.
- **H4.** Meters (crowd noise, rally) never claim to change the odds.
- **H6.** Real skill is labelled, and real. A manager's call
  (`ARCADE-MANAGER.md`) is the one place the player changes the odds: the
  briefing says what each grade is worth before the puzzle starts, the grade
  goes to the server with the roll, and the server applies exactly that. It is
  a separate moment between shows, never part of the pull, so H3 still holds
  for the shake.
- **H5.** No real money, no purchases, no countdown pressure near a reward
  moment. We borrow the feel of a slot machine, not its business model.

## 7. Respect the player

- **R1. Skippable.** A tap on the field during a show jumps straight to the
  settled state. That includes the spin: the play settles the moment the
  server answers. Between the CPU's at-bats, the same tap starts the next one
  now. Roll stays Roll: it never doubles as skip.
- **R2. The other side gets its moment too.** On "Normal", CPU and opponent
  plays run at full length, with a 1.4 s breath between the CPU's at-bats.
  "Fast" turns them into highlight cuts at 35% speed with a short breath. If
  several plays arrive at once, they run back to back at catch-up speed. Long
  waits are fixed with the tap (R1), not by rushing everyone.
- **R3. One control for sound.** The speaker button cycles **All** (sounds and
  announcer) → **Sounds** (no voice) → **Off**. The choice is remembered.
  Audio starts on the first tap, as browsers require. The tap that starts a
  game counts, so the opener can be heard; after a reload it plays silent.
- **R4. Reduced motion.** With `prefers-reduced-motion`, there's no shake,
  flash, confetti or reel blur. Stamps fade in, dice switch faces, and all
  sound stays.
- **R5. The voice is for highlights.** The announcer speaks on tier 2+ plays,
  near misses, big defensive outs, the leadoff walk-up and inning summaries,
  not on every pitch. Every play still gets a written line.

## 8. Sound direction

Two layers, like a ballgame on the radio with the window open:

- **The park**: crowd bed, cheers, roars, groans, "ohhh"; organ; bat crack,
  mitt pop, umpire; stadium horn; fireworks.
- **The booth**: the announcer. For now it's speech synthesis, a placeholder
  for recorded or generated voice.

**Mix**

- Master compressor on everything. Big cues duck the crowd bed. The announcer
  ducks the crowd while it speaks.
- The crowd bed never stops during a game. Its level follows tension and the
  crowd meter.
- The organ plays in C. Reward chimes sit on the C-major pentatonic so
  stacked chimes never clash.

**Placeholders**

- Every sound is a named **cue** (e.g. `bat.crack`, `crowd.roar`,
  `organ.charge`). For now each cue is synthesized in Web Audio: no files, works
  offline.
- To replace one, drop a produced file in `frontend/public/sfx/` and map the
  cue ID to it in `SAMPLE_OVERRIDES` (`fx/audio/cues.ts`). The cue ID, timing
  and trigger stay the same.
- `docs/SOUND-CUE-SHEET.md` lists each cue: where it fires, the brief for a
  sound designer, and a prompt for a sound-generation model.

**Public domain only**: "Charge!" (traditional bugle call), "Take Me Out to the
Ball Game" (1908), the "Let's go!" clap. No modern stadium anthems.

## 9. Visual direction: keep it printed

The game is a risograph print. Effects stay inside that world:

- **Press slip** is our screen shake. On impact the colour plates jump off
  register (offset shadows jitter) and the page jolts.
- **Confetti** is printed chips: flat spot inks with an ink keyline.
- **Starburst** is halftone rays in yellow and pink behind the stamp. The rays
  stay on the field: the scoreboard above must stay readable, because the runs
  land there.
- **Flash** is a flood of spot ink laid over the page with `multiply`, like a
  second pass through the press.
- **The matchup sits in foul ground.** The batter's card is off third, the
  pitcher's off first, sized to the field so they clear the infield on a
  360 px phone. Shows draw over them. The play-by-play sits right under the
  field, latest call biggest.
- **Stamps** are the outcome words, slammed on at an angle. A stamp is never
  wider than the field: long headlines ("Grand slam!") shrink to fit rather
  than run off the edge.
- **Never** gradients, glows, blur or 3D chrome.

## 10. Timing budgets

Reveal-to-settle, at normal speed for your own roll. Opponent rolls run the
same length on "Normal" (×1); "Fast" CPU pace is ×0.35; catch-up is ×0.5.
Bumpers never drop below ×0.55.

| Phase | Budget |
| --- | --- |
| Minimum spin (your roll) | 650 ms |
| Minimum spin (theirs) | 350 ms |
| Die 1 → die 2 lock, no tease | 180 ms |
| Tease | 700–1300 ms |
| Tier 0 show | 1100 ms |
| Tier 1 show | 1500 ms |
| Tier 2 show | 2100 ms |
| Tier 3 show | 3200 ms |
| Tier 4 show | 4500 ms |
| Opener ("Play ball!") | 2400 ms |
| Inning bumper | 2200 ms |
| Seventh-inning stretch bumper | 3800 ms |
| Breath between CPU at-bats | 1400 ms ("Fast": 120 ms) |
| Run token flight, each | 450 ms, staggered by 220 ms |

**Automation clock.** End-to-end tests set `localStorage['dice-baseball:fx-time-scale']`
(0.25 by default, `E2E_FX_TIME_SCALE` to change it) so every show timer runs
four times faster. The flow and the order of beats are unchanged; only the
clock is. Players never see it, and values outside 0–1 are ignored.

## 11. Haptics

The more common the moment, the subtler the buzz. Android only:
`navigator.vibrate` isn't available on iOS Safari.

| Moment | Pattern (ms) |
| --- | --- |
| Wind-up tick | 8, about every 110 ms while held |
| Die lock | 18 |
| Tier 0 / 1 | 25 / 40 |
| Tier 2 | 40, 30, 60 |
| Tier 3 | 50, 30, 50, 30, 120 |
| Tier 4 | 60, 40, 60, 40, 100, 60, 160 |
| Bad-for-you big play | 90 (one dull thud) |

## 12. What is deliberately *not* here (yet)

- Shake-to-roll with the phone's motion sensor (iOS needs a permission
  prompt).
- Real announcer recordings and produced SFX (the cue sheet is the brief).
- Sounds made for the manager's calls: they borrow existing cues for now (see
  the decision log).

---

## Decision log

Newest first. Record the *why*, so later sessions don't undo a choice by
accident.

- **2026-12-09: Manager's calls live between shows, and their points ride the
  show.** The manager update (`ARCADE-MANAGER.md`) was built on the old game
  screen and stacked onto this one. Three rules came out of putting them
  together. (1) The server offers the next call in the same answer as the
  play before it, so the call, the "calls left" diamonds and the points total
  all wait for that play's show to settle: showing them early would give away
  the result (H2). The show store carries each play's pay-out and releases it
  on the stamp, with one chime per line; a skip counts it at once. (2) The
  puzzle is the wind-up: when a call is answered or passed up the dice are
  thrown straight away, with no second hold-to-shake, and the CPU's breath
  waits while a call is open. (3) No new cues: the call opens on `organ.stab`
  and `crowd.ohh`, the signs are notes of `total.pop`, grades land on
  `stamp.thud` with `chime.run` or `organ.womp`. The cue sheet says where each
  cue fires in the roll; these extra uses are listed in `ARCADE-MANAGER.md`.
  The opener card carries the pennant-chase stage ("Game 4 of 9 · Dog Days")
  instead of a second title card. Every puzzle can be tried in the FX Lab.

- **2026-12-08: The other side's at-bats play at full length; a tap moves
  things along.** In play-testing, "Normal" felt rushed: CPU plays at 75% with
  a 550 ms gap meant its half went by before a result could land, and the
  inning cards were gone before they were read. A slot machine lets every
  result breathe, so the CPU's plays now run at full length with a 1.4 s
  breath between at-bats, and the bumpers hold longer (2.2 s; 3.8 s for the
  stretch, so "Take Me Out" can be heard). Time is the cost, so the tap pays
  it back: it now skips the spin (the play settles when the server answers)
  and the breath (the CPU bats now), as well as the show. "Fast" is unchanged.
- **2026-12-08: The matchup moves into the field's empty corners.** The
  matchup row under the field pushed the play-by-play below the dice dock,
  while the foul ground beside the infield sat empty. The batter's card now
  sits off third and the pitcher's off first, and the play-by-play moves up
  under the field: latest call large, the next two smaller, older ones fading.
  The yellow name tag at home plate went too: with the card beside it, it said
  the same name twice. The card plays the walk-up animation instead. The FX
  Lab keeps the tag, since it has no cards.

- **2026-12-07: The first pitch gets an opener.** The game used to start cold:
  the CPU's reels spun half a second after the board appeared, before the
  player knew where to look. A slot machine announces the session before the
  first pull. "Play ball!" sets the stage, tells you who is home, and
  starts the crowd. It has its own original fanfare rather than "Charge!",
  because Charge is earned (a full crowd meter) and must stay a reward. It is
  derived from the state (first inning, nobody out, on or across, both lineups
  at the top), so a reconnect mid-game never replays it.

- **2026-12-07: A 1-2-3 inning is a defensive win of its own.** "Side retired"
  read the same whether the opponent loaded the bases or went down in order.
  Three up, three down is the pitcher's jackpot, so it gets its own stamp and
  an escalator. It is derived, not tracked: runners only leave the bases by
  scoring, so empty bases and no runs in the half mean nobody reached. Without
  per-inning scores it never fires (H1: don't guess).
- **2026-12-07: Roll's hit box holds still; its plate moves.** The breathing,
  hot pulse, nudge and shake used to scale the button itself, so the tap
  target drifted under the thumb, a nudge could remount the button mid-press
  (swallowing the release), and test automation waited for the button to stop
  moving. The motion now lives on the printed plate inside a fixed button.
- **2026-12-07: Tests run the shows on a faster clock, not with shows off.**
  A full show on every turn pushed the 60-turn e2e loop past its 5-minute
  budget. Turning the shows off in tests would stop them from checking the
  real turn loop (the display lagging the server, the queue, the bumpers), so
  the show runner's timers take a scale factor instead.
- **2026-12-07: A pair on the dice gets a callout.** One roll in six shows a
  pair, and matching symbols are the oldest small win on a reel: it gives some
  outs a sparkle of their own before the result lands. It is about the dice
  only, so it never says the pair helped (H4), and it is small and gone by the
  reveal (P3).
- **2026-12-07: The final score counts up visitors first.** Counting both
  sides at once read as a tie halfway through. Counting the top line first,
  then letting the home side climb, makes the last digit the decider.
- **2026-12-07: The FX Lab stages moments with a client-side copy of the
  server's rules.** Waiting for a grand slam in a real game takes dozens of
  at-bats, so nobody would tune it. `fx/sim.ts` reports plays the way the server
  does (same base running, same inning and game-over rules) and the Lab feeds
  them to the real director and stage. It is never used in a real game (H1).
  The unit tests use the same module, so the Lab and the tests can't disagree.
- **2026-12-07: The cue sheet is data, the doc is its printout.** Briefs and
  generation prompts live in `fx/audio/cueSheet.ts` so the Lab can show them
  next to each sound; `docs/SOUND-CUE-SHEET.md` lists the same entries and a
  unit test fails if a cue is missing from either, or has no recipe.
- **2026-12-07: The scoreboard outranks the starburst.** The first pass let a
  tier-4 starburst cover the whole screen, scoreboard included. The rays were
  louder, but the run tokens landed under them and the new score was
  unreadable: the payoff hid behind its own decoration. Rays are now clipped
  to the field.
- **2026-12-07: Skip is a tap on the field, not the Roll button.** Roll doubled
  as skip in the first draft. Thumbs rest on Roll, so a resting thumb would cut
  shows short, and a tap meant as a skip on the last frame could land as the
  next roll.

- **2026-12-07: Escalation is capped at +1 early and +2 late; tier 4 is
  reserved.** The first draft let any two escalators stack, so a game-tying
  two-out single in the 3rd got home-run treatment and a go-ahead solo shot in
  a 0–0 3rd went "legendary". When the top tier fires often it stops meaning
  anything. Late innings get the extra headroom because that's when baseball
  is loudest.

- **2026-12-07: Perspective is the viewer's, not the batter's.** With ~69%
  outs, celebrating only the batting side would leave half the game flat.
  Reading every play from the viewer's chair turns the CPU's half into a
  stream of defensive wins.
- **2026-12-07: The dice are slot reels.** The engine decides the outcome
  server-side, and the dice only nudge the odds (±5%). So the dice are theatre,
  and the honest version of the slot-machine feel is: the reels spin while the
  server answers, then stop on the real faces.
- **2026-12-07: The tease is chosen after the result is known.** It's how
  slot machines build anticipation, and it lets the tease scale with the
  payout. It's not always followed by a payout, so it stays exciting. It never
  shows a fake final face (H1).
- **2026-12-07: Placeholder audio is synthesized, not generated files.** Zero
  assets, works offline, instant to tweak. The cue registry, not the sounds, is
  the contract: produced files drop in per cue without code changes elsewhere.
- **2026-12-07: The announcer uses speech synthesis for now, for highlights
  only.** Voices vary by device and can't be routed through Web Audio (no
  reverb, no ducking from inside the graph), so it stays sparse until there are
  real recordings.
- **2026-12-07: A "crowd noise" meter replaces any fake multiplier.** It gives
  the always-moving progress feel without implying the odds changed (H4). When
  it's full, the organ plays "Charge!" as you wind up your next roll.
