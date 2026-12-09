# Arcade: You Are the Manager

How the solo game against the computer works since the manager update: what
the player does, how skill reaches the dice, what points buy, and where the
numbers live. For the research behind it see
[`research/GAMIFICATION-BRAINSTORM.md`](./research/GAMIFICATION-BRAINSTORM.md).

> Naming: this is the **Arcade** tier with the player cast as the club's
> manager. It is not the "Manager Mode" tier in `EXPERIENCE-TIERS.md`
> (25-man rosters, bullpens), which is still unbuilt.

## The loop

1. **Play ball.** Home → *Play ball* starts the next game of the pennant chase
   with the player's team at home. At-bats resolve as before: stats, two dice.
2. **Make the calls.** A few times a game, in big spots, the game stops for a
   *manager's call*: one short puzzle. Its grade tilts that one at-bat.
3. **Build the club.** Good baseball, good calls and the result pay points.
   Between games they buy front-office upgrades in the Clubhouse.
4. **Climb.** A win moves the club up a nine-stage ladder of tougher opponents.
   Win the ninth and a pennant is hung; the next season is harder.

Friend-vs-friend games are untouched: no calls, no points, no tilt.

## Manager's calls

| Call | Side | Puzzle | Perfect / good |
|---|---|---|---|
| Green light | Batting | Stop a moving ball in the sweet spot | Inner band / outer band |
| Flash the signs | Batting | Repeat the coach's sign sequence | No mistakes / one |
| Mound visit | Fielding | Same timing puzzle, reskinned | Inner band / outer band |
| Set the defence | Fielding | Spray chart flashes; pick the busiest zone | Busiest / second busiest |

**When one is offered** (`nextMoment` in `backend/src/services/manager.ts`):

- The at-bat's leverage is 2 or more: a runner in scoring position, or the 7th
  inning or later with the score within two. The first batting at-bat of every
  game also gets one ("Set the tone") so nobody waits for the fun.
- At least 5 at-bats since the last call, and the game's budget (6, +1 per
  Bench Coach level) is not spent.
- Calls are paced: by inning *n* at most ⌈n/9 × budget⌉ have been offered.
- Before the 8th, neither side of the ball may get ahead of the other. The
  visitors bat first each inning and would otherwise take every call.

**What a grade does** (`CALL_TILT`): the engine's `applyTilt` moves a share of
the other side's probability. Perfect moves 35% (at bat, roughly .320 → .560 on
base), good 18%, a miss gives 8% back. Skipping ("Let them play") is neutral.

**New managers learn one puzzle at a time** (`kindsFor` in `career.ts`): game 1
has only the timing puzzle, game 2 adds signs, game 3 adds the spray chart.

**Trust:** the puzzle runs in the browser and the client reports the grade.
That is fine against the computer, where cheating only fools yourself. It is
the reason calls must not be added to friend games without a server-checked
design (for example both players guessing a hidden pitch).

## Points

| For | Points |
|---|---|
| Perfect / good call | 60 / 30 |
| "Called it": perfect call and the play goes your way | +20 |
| Your hitters: walk, single, double, triple, home run | 5, 10, 20, 30, 40 |
| Each run you score | 10 |
| Your pitcher: strikeout | 5 |
| Scoreless half inning in the field | 20 |
| Win / shutout / walk-off | 150 / +50 / +50 |
| Loss | 25 |

A typical game pays 450 to 1,000. Points bank into the career when the game
ends; a forfeit banks nothing and counts as a loss.

## Career

One JSON document per user (`users.career`, migration
`20261208120000_manager_career.sql`; in memory under `DATA_STORE=memory`).

- **Front office** (`UPGRADES`): Hitting Coach and Pitching Coach (+1.5% tilt a
  level, all game), Advance Scout (every puzzle more forgiving), Bench Coach
  (+1 call a game). Five levels each; level *n* costs 400 × *n*.
- **Pennant chase** (`LADDER`): nine stages from Spring Training (computer
  handicapped 10%) to the World Series (computer boosted 6%). A loss never
  demotes. Each pennant adds 2% to every stage of the next season.
- **Rank** (`rankFor`): a title from lifetime points. Cosmetic.
- **Exhibitions** (`POST /api/games/cpu` without `career: true`) pay points
  but do not move the ladder and have no handicap.

Measured over 500 simulated games per row (Mariners fixture vs Yankees
fixture, so the matchup itself leans to the computer):

| Stage | Skipping calls | All good | All perfect |
|---|---|---|---|
| 1 Spring Training | 67% wins | 73% | 80% |
| 5 Rivalry Week | 42% | 43% | 48% |
| 9 World Series, no upgrades | 23% | 22% | 34% |
| 9 World Series, coaches at 3 / 5 | — | 41% | 53% |

## API

- `POST /api/games/cpu { teamId, career: true }` — next ladder game. The game
  carries `manager` (rules, `pending` call, points, tally, calls).
- `POST /api/games/:id/roll { call?: { id, grade } }` — `id` must match
  `manager.pending.id`. The play returns `manager: { call, events, points }`.
- `GET /api/career` — career, rank, ladder, front office.
- `POST /api/career/upgrades/:key` — buy one level.
- `POST /api/dev/career { userId, career }` — dev only: jump a career anywhere.

## On the game screen

The game screen is the roll show from [`GAME-FEEL.md`](./GAME-FEEL.md); the
manager's furniture follows its rules.

- **Timing.** The server answers a roll with the play, its points and the next
  call together. The screen holds all three until that play's show has settled
  (or been skipped): the points total and the pay-out pops are released by the
  show store on the stamp (`points`, `pop` in `fx/showStore.ts`), and the call
  opens 750 ms after the show ends. `fx/__tests__/managerShow.test.ts` guards
  this.
- **The throw.** Answering a call (or "Let them play") throws the dice at
  once; the puzzle stands in for hold-to-shake. The CPU does not bat while a
  call is waiting, and a tap on the field opens the call.
- **Sound.** Borrowed cues, no new ones: `organ.stab` + `crowd.ohh` when a call
  opens, `ui.tap` on "Make the call", `total.pop` at four pitches for the
  signs, `mitt.pop` / `bat.tock` for a puzzle answered well or badly,
  `ball.whoosh` as the spray chart flashes, `stamp.thud` for the grade with
  `chime.run` (perfect, good) or `organ.womp` (miss), and one `chime.run` per
  pay-out line as a play lands.
- **Opener and final.** "Play ball!" is billed with the stage ("Game 4 of 9 ·
  Dog Days"). The final screen adds the clubhouse report under the box score,
  "Next game" / "Run it back", and "Spend points".
- **FX Lab.** `/lab` has a chip for each call, to try the puzzles and hear them.

## Left open on purpose

- **Dugout tricks.** The Clubhouse shows a locked "Equipment room" slot. One-use
  power-ups (pinch hitter, rally cap, reroll) would be a new field on `Career`
  plus a second kind of input on the roll, alongside `call`.
- **More puzzles.** A new `MomentKind` needs a line in `MOMENT_KINDS`, a
  component in `frontend/src/components/manager/` and a case in `MomentOverlay`.
- **Produced sound.** The calls reuse the roll show's synthesized placeholders.
  When `SOUND-CUE-SHEET.md` cues are replaced with produced audio, decide
  whether the calls deserve cues of their own.
