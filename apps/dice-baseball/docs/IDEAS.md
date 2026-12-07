# Dice Baseball — Ideas Inbox

Ideas waiting to be sorted. Nothing here is decided: an idea leaves this file
when it moves into [`FUTURE-ROADMAP.md`](./FUTURE-ROADMAP.md), or when a rule
change is recorded in the decision log of [`GAME-FEEL.md`](./GAME-FEEL.md).

Each entry keeps the idea as it was given, then notes what it touches and what
is still open. The **kind** is a first read, not a ranking:

- **Quick change**: small enough to approve and do in one pass
- **Research**: a question to answer before building anything
- **Explore**: a direction to prototype and play-test

---

## Captured 2026-12-07, after playing the game-feel build (PR #56)

Unsorted, in the order they came up.

### 1. The odds feel stacked against the player

> We need a strong assessment of the game probability mechanics. After several
> rounds of play I have never once won a game against the CPU and I may have
> not even scored a run, where the CPU scores 3 or more!

**Kind:** Research, and possibly a bug.

**Known so far:** nothing has been measured. The engine weights outcomes about
60% by player stats and 40% by the dice (`SERVICES.md` §2, the app's
`CLAUDE.md`). The CPU plays a real club's best lineup and its best starter.

**First step:** simulate a large batch of games with the real engine and the
real matchups, both ways round, and report:
- win rate
- runs per game for each side
- outcome rates against real MLB rates

Rule out anything that treats the two sides differently:
- home vs visitor
- CPU vs human
- which pitcher's stats are applied to which batter

**Open:**
- How often should a player beat the CPU in Arcade mode? About half the time,
  or slightly favoured?
- Do we want difficulty levels?

### 2. A meta game: mini-games on the field

> We need to explore more mechanics for the meta game that begs interaction.
> Throughout the game we can trigger mini-games that require tapping elements
> on the play field. The result of those interactions could be things like
> money to gather for your player salaries and trades, or mini puzzles that
> help make a better outcome of the at bat. It would not be every at bat, but
> enough to make the game not just rolls and keep users playing towards a
> bigger goal.

**Kind:** Explore. This is a big one.

**Touches:**
- **GAME-FEEL H3 (no fake skill).** A mini-game that really changes the at-bat
  is real skill, so it's allowed. But its result then has to be an input the
  server accepts and checks (H2: the server is authoritative). That means
  engine and API work, not only presentation.
- **GAME-FEEL H5 (no real money, no purchases).** Earning in-game money fits.
  Buying it with real money doesn't.
- **`EXPERIENCE-TIERS.md`.**
  - Salaries there are a cap you build under, not something you earn. Earnings
    would change that model.
  - Its real-money wager idea already conflicts with H5 and needs a decision
    either way.

**Open:**
- What is the bigger goal: a season, a franchise, a collection?
- How often do mini-games come up, and how long does each take?
- What kinds: tap targets, timing, puzzles?
- Does a mini-game change the at-bat, or only feed the economy?
- How do we keep it fair in head-to-head games?

**First step:**
1. Sketch three to five candidate mini-games, each with its trigger, its length
   and its reward.
2. Prototype one in the FX Lab (`/lab`) and play-test it.

### 3. Slow the CPU down, and let a tap move things along

> Even in Normal mode the CPU speed feels rushed. It even feels rushed between
> each at bat and inning and other game events. Lets milk those a little more
> but allow a tap to zip through them to the next action.

**Kind:** Quick change.

**Today:**
- CPU and opponent shows run at 75% of full length (GAME-FEEL R2).
- The pause between CPU at-bats is 550 ms (`CPU_GAP_MS` in `pages/Game.tsx`).
- The inning bumper lasts 1700 ms (GAME-FEEL §10).
- A tap on the field skips a show or a bumper. It doesn't skip the pause
  between at-bats.

**Proposal:**
- On Normal, play the CPU's shows at full length.
- Give the pause between at-bats about 1.2–1.5 s, and let the bumpers linger
  longer.
- Make a tap skip the pause as well, so it always jumps to the next action.
- Leave Fast as it is.
- Update R2 and §10, and log the decision.

**Open:** the exact numbers. Tune them in the Lab.

### 4. Research session: the best possible game audio

> The audio is a huge upgrade. We need to do a research session to find out
> what the latest and greatest Audio APIs and generative Models (as well as
> canned recordings we can simply playback) to make the game sound as good as
> it can be and still feel live and unique. There could be a mix of approaches
> to do this as efficiently and cost effective as possible.

**Kind:** Research.

**Scope:**
- Generative sound-effect models and APIs
- Voice and text-to-speech for the announcer, including player names spoken on
  the fly
- Organ and music
- Recorded libraries and their licences
- Generating in advance vs generating live
- Cost, latency and download size for a phone web app

**Keeping it live and unique:** variation, layering, and random choice among
takes. Likely a mix: a generated bank plus live synthesis for the crowd bed.

**Input:** `SOUND-CUE-SHEET.md` already lists all 35 cues with a brief and a
generation prompt each, so options can be scored cue by cue.

**Output:** a recommendation for each cue group, with a cost estimate.

### 5. Stands in view; big plays sell jerseys

> Maybe even have the audience stands in view and on a big play dollar signs
> light up to symbolize people buying a players jersey and that goes to your
> earnings.

**Kind:** Explore. It depends on the economy in idea 2.

**Notes:**
- It gives the pay-out somewhere to go: the money visibly flows to your
  earnings, like coins counting up on a slot machine.
- The stands would also give the crowd meter a body.
- It stays within H5 only if the earnings are in-game.

**Open:**
- What do earnings buy?
- Does the amount scale with the reward tier, or with the player's star power?
- Where do the stands fit on a phone screen?

### 6. Move the batter and pitcher cards beside the diamond

> If we move the batter/pitcher info into the empty space we can bump up the
> play by play or have room for other UI.

An annotated screenshot shows where:
- the **At bat** card goes in the empty space left of the infield
- the **Pitching** card goes in the empty space right of the infield

**Kind:** Quick change (layout).

**Gains:** the row under the field is freed. The play-by-play can grow from
one line to several recent plays, or the row can hold new UI, such as earnings
or a mini-game tray.

**Check:**
- On narrow phones (360 px) the side spaces are small, so the cards need a
  compact form: a name and one stat.
- They mustn't cover the runners at first and third, the ball's flight, or the
  outcome stamp.

**Open:** what goes in the freed row.

---

## Process and organization (to discuss)

To settle when these are sorted:
- How ideas get sorted
- Where research write-ups and prototypes live
- How a decision moves from here into the roadmap or the game-feel rules
