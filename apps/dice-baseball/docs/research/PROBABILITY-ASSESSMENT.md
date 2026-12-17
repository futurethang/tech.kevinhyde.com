# Dice Baseball: probability and balance assessment

December 2026. Research only: nothing in the engine, its constants or its tests was changed.

## Summary

**Neither side has a built-in advantage, so this is not a bug that makes the CPU win.** Over 10,000 seeded games per matchup, played through the real code path (`createCpuGame` and then `playTurn`), identical teams split 49.8–51.1% for the home team (the human). Every per-plate-appearance rate is the same for both sides. No code path treats the CPU, the visitor or the top of the inning differently.

What play-testing hits instead is a **low-scoring engine with two real bugs, where the dice hardly matter**:

1. **Low scoring.** Real club lineups score **3.3 runs per team per game**. MLB scored **4.48** in 2026. A team is shut out in **12–16%** of games, and **80%** of half-innings are scoreless. The main causes:
   - Runners only move when forced (no scoring from second on a single, no sac flies).
   - Each club's best starter pitches all nine innings.
2. **Bug: strikeouts run backwards.** A hitter with a good eye (many walks, few strikeouts) strikes out *more* in this engine, not less: **32.8%** against **12.5%** for a free swinger. Bellinger strikes out 14% of the time in real life and 28% here. This hurts the best hitters most, which is part of why real lineups score less than league-average synthetic ones (3.3 against 4.05).
3. **The dice decide almost nothing.**
   - Rolling a 12 instead of a 2 changes the outcome of only **2.5%** of plate appearances. On average, a roll changes the result **0.48%** of the time compared with rolling a 7.
   - Of the part of a result that isn't a pure coin flip, stats explain **97%** and dice **3%**. The docs claim 60% and 40%.
   - The code's dice shift is 5% (`× 0.05`); the docs say 15%.
4. **Smaller bugs:**
   - Triples are always about 1.0%, whatever the stats, because a probability floor overrides them.
   - The bottom of the 9th starts even when the home team is already ahead.
   - ERA is never used.

**How big is the effect on the play-test?** Over a long run, a human with a typical club should win **40–60%** of games against the CPU, depending on the two clubs (NYY against SEA is 58/42). Going winless over a handful of games happens often enough (about 1 in 13 over five games at 40%). Never scoring a run is a different matter: at a 12–16% shutout rate, being shut out five games running happens between **1 in 10,000 and 1 in 40,000** times. If that really happened, the production data is worth a look, because this engine can't explain it. There's a query for it under [Open questions](#open-questions).

**Recommendation:** fix the two bugs, then choose a balance option (below). My pick is **Option B**, MLB-calibrated:
- about 4.5 runs per team
- 5–6% shutouts
- a strong club beats a weak one 84% of the time, not 91–99%

Then decide separately how loud the dice should be (Option C). Fixing the strikeout bug *alone* makes stats far too decisive (a strong team beats a weak one 99% of the time), so it must ship together with the stat damping in Option B.

## Method

### The harness

`backend/src/scripts/balance-sim.ts` plays full games through the same functions a real game uses, on the in-memory store:

- **Teams.** The human's team is made the way `POST /api/teams/from-club` makes it (`createTeam` + `updateRoster(lineupToRoster(getClubLineup(club)))`).
- **CPU games** go through `createCpuGame` (the service behind `POST /api/games/cpu`). The CPU is the visitor, fields its club through `clubs.ts`, and the human rolls both sides.
- **Human-vs-human games** go through `createGame` + `joinGame`, and each side rolls its own half-inning.
- **Every at-bat** goes through `playTurn`. That function rolls the dice, calls `applyMove` → `resolveAtBat`, `advanceRunners` and `handleInningLogic`, then saves the game.
- The old `scripts/simulate-game.ts` demo calls the engine functions directly. The harness doesn't build on it, because `playTurn` is the real path.

The randomness comes from two sources:

- **`--rng math` (default).** This matches production: the game runs in default mode and draws every roll from `Math.random`. The script swaps `Math.random` for a seeded sfc32 generator, one seed per game, so runs repeat exactly.
- **`--rng xorshift`.** This uses the game's own deterministic mode (`simulation-rng.ts`). The results match `--rng math` within the confidence intervals (for example, NYY mirror home win rate 49.3% against 50.9%, runs 3.44/3.21 against 3.38/3.26), so the game's RNG isn't skewing anything.

How to run it, from `apps/dice-baseball/backend`:

```bash
npx tsx src/scripts/balance-sim.ts                    # all matchups, 10,000 games each (~4 min per matchup)
npx tsx src/scripts/balance-sim.ts --games 2000 --scenario mirror-nyy-cpu
npx tsx src/scripts/balance-sim.ts --rng xorshift     # the game's own seeded mode
npx tsx src/scripts/balance-sim.ts --tune calibrated  # a tuning option (runtime patch, this process only)
npx tsx src/scripts/balance-sim.ts --analyze          # outcome by dice total, dice-vs-stats split
npx tsx src/scripts/balance-sim.ts --json out.json    # raw numbers
```

### Teams

- **NYY and SEA** come from `fixtures/club-rosters.json`, fielded by `buildClubLineup`:
  - NYY: Judge (1.145 OPS), Stanton, Rice, Bellinger, …, with Fried starting (2.86 ERA, 1.10 WHIP).
  - SEA: Raleigh (.948), Canzone, Refsnyder, Naylor, …, with Woo starting (2.94 ERA, 0.93 WHIP).
- **Synthetic clubs** are added to the fixture rosters, so `clubs.ts` fields them like any other club:
  - **Average:** every hitter at .720 OPS / .400 SLG, 40 walks and 100 strikeouts per 500 AB; pitcher 4.00 ERA, 1.30 WHIP, 8.5 K/9, 3.0 BB/9, 1.2 HR/9. Every engine modifier comes out at exactly 1.0.
  - **Strong:** .880 OPS / .510 SLG, 60 BB / 95 K; pitcher 3.00 ERA, 1.08 WHIP, 10.0 K/9, 2.4 BB/9, 0.9 HR/9.
  - **Weak:** .630 OPS / .345 SLG, 28 BB / 125 K; pitcher 5.20 ERA, 1.50 WHIP, 7.0 K/9, 3.8 BB/9, 1.5 HR/9.

### Statistics and reference data

- **Confidence intervals.** Proportions use the 95% Wilson interval; means use ±1.96 × SD/√n. Differences between sides are two-proportion z scores.
- **Sample sizes.** 10,000 games per matchup, which is 770,000–840,000 plate appearances.
- **MLB reference.** Baseball-Reference, *Major League Batting Year-by-Year Averages*, per team per game, **2026 season**: <https://www.baseball-reference.com/leagues/majors/bat.shtml>. It gives 4.48 R/G, 37.84 PA, 8.20 H, 1.54 2B, 0.14 3B, 1.15 HR, 3.36 BB, 0.65 HBP and 8.38 SO. The per-PA rates below are derived from those per-game figures. 2025 (4.45 R/G) and 2024 (4.39) are nearly the same.

### Dice versus stats

`--analyze` calls the real `resolveAtBat` over a grid of 20,000 evenly spaced random draws for each dice total. That gives the exact outcome distribution, with no sampling noise.

To split up where a plate appearance's value comes from:
- It scores each outcome with wOBA weights (BB .69, 1B .88, 2B 1.25, 3B 1.58, HR 2.00, outs 0).
- It uses 36 real matchups: every NYY and SEA lineup hitter against both starters.
- It splits the variance three ways: **stats** (which matchup), **dice** (which 2d6 total) and the **uniform draw** that picks the outcome from the final probabilities.

## 1. How one at-bat is resolved

Each step below is followed by what depends on side, turn number or seed.

1. **The roll.** `playTurn` (`game-service.ts:677`) checks the caller may roll (`isUserTurn`). In CPU games the human rolls for both sides, and that check is the only place CPU games differ. It then draws two dice with `Math.floor(nextRandom(game) * 6) + 1` (`:686–687`).
   - `nextRandom` is `Math.random` in default mode (production). In deterministic mode it's the game's own xorshift32 stream.
   - Each at-bat draws four numbers in order: die 1, die 2, the outcome draw, and the commentary-template draw. Nothing depends on the turn number.
2. **Batter and pitcher** (`applyMove`, `:456–463`):
   - Top of the inning: the visitor bats and the home starter pitches. Bottom: the reverse.
   - The batter is the roster slot whose `battingOrder` equals `lineupIndex[side] % 9 + 1`. Each side keeps its own place in the order.
   - The pitcher is the slot with position `SP`. That starter pitches the whole game; there is no bullpen.
   - Stats come from `playerData`, snapshotted from the players table when the game is created. If a player isn't found, the engine silently uses league-average stats (`:483–509`). That's the only route by which one side could play with different stats from the ones shown, and both sides are treated the same way.
3. **Modifiers** (`game-engine.ts:340–404`):
   - **Batter.** `hit = OPS/.720`, `power = SLG/.400`, and `discipline = (BB/AB ÷ .08) / (SO/AB ÷ .20)`. A zero walk or strikeout rate falls back to the average.
   - **Pitcher.** `whip = 1.30/WHIP` (with WHIP floored at 0.8), `k = K9/8.5`, `bb = BB9/3.0` and `hr = HR9/1.2`. A zero falls back to the league average. **ERA is never read.**
   - **Per outcome** (clamped):
     - Home runs: `power × 1.2` and `hr`.
     - Triples: `power` and `1/(whip × 0.8)`.
     - Doubles: `hit × power` and `1/(whip × 0.9)`.
     - Singles: `hit` and `1/whip`.
     - Walks: `discipline` and `bb`.
     - Strikeouts: `1/discipline` and `k`.
     - Fly outs: `power`.
     - Ground outs: nothing.
4. **Combining** (`resolveAtBat`, `:495–527`):
   - Positive outcomes (H, BB): `base × batterMod × pitcherMod`.
   - Outs: `base × (1/batterMod) × pitcherMod`.
   - The results are normalized to sum to 1.
   - Tier modifiers (fatigue) are stubs that return 1.0. Fatigue would use `currentBatterIndex`, both teams' plate appearances together, as the pitcher's count (`game-service.ts:513`).
5. **Dice bias** (`:530–534`, `applyDiceBias` `:413–468`):
   - `bias = (total − 7)/10`, from −0.5 to +0.5, and `shift = |bias| × 0.05`.
   - A high roll moves `shift × P(outs)` from outs to hits and walks. A low roll moves `shift × P(hits and walks)` the other way. Because outs carry about 0.68 of the mass and hits and walks about 0.32, **high rolls move about twice as much as low rolls**.
   - After that, every outcome is floored at 0.01 and the results are renormalized.
6. **Selection.** `weightedRandomSelect` walks the outcomes in registry order (HR, 3B, 2B, 1B, BB, K, GO, FO) and returns the first whose running total exceeds the uniform draw.
7. **Runners.** Each outcome's `advanceRunners` moves runners only when forced:
   - Single: everyone moves up one base.
   - Double: runners score from second and third, and a runner on first goes to third.
   - Outs never move anyone, and there are no double plays.
8. **State** (`applyMove`, `:528–583`):
   - Outs, the score, the line score and team stats are updated, and the batting side's lineup index moves on.
   - `handleInningLogic` ends the half-inning at three outs and checks for a walk-off.
   - After any bottom half from the 9th on, it ends the game if the score isn't tied.
   - `playTurn` names the winner from the final score (`:693–697`).

**Nothing depends on the seed except the random draws themselves.** The only side-dependent steps are which team bats in which half and who may roll. Those are symmetric, and the mirror matches below confirm it.

## 2. Findings

### 2.1 Mirror matches: no side bias

10,000 games each, `--rng math`:

| Matchup | Home (human) wins | Runs/game, visitor / home | Shut out, visitor / home | Largest per-PA z, home vs visitor |
|---|---|---|---|---|
| Average vs average (CPU game) | **49.8%** [48.8–50.7] | 4.17 ±0.06 / 3.93 ±0.06 | 8.5% / 8.6% | 1.43 (K) |
| NYY vs NYY (CPU game) | **50.9%** [49.9–51.9] | 3.38 ±0.05 / 3.26 ±0.05 | 13.0% / 12.1% | 1.81 (2B) |
| NYY vs NYY (human vs human) | **50.5%** [49.5–51.4] | 3.38 ±0.05 / 3.24 ±0.05 | 13.3% / 12.1% | 2.30 (3B) |
| NYY vs NYY (CPU, `--rng xorshift`) | **49.3%** [48.3–50.3] | 3.44 ±0.05 / 3.21 ±0.05 | 12.5% / 12.9% | — |

Every per-PA difference is within noise. With 24 outcome comparisons, one |z| above 2 is expected by chance.

The visitor's runs per game come out slightly higher only because the home team skips the bottom of the 9th when it leads. Per plate appearance the two sides are identical.

The engine gives no home advantage beyond batting last, and that is worth about nothing here. Real baseball has a small home edge. Whether the game wants one is a design choice.

### 2.2 The fixtures and team strength

| Matchup (human is always home) | Human wins | Runs/game, CPU / human | Human shut out | CPU shut out |
|---|---|---|---|---|
| Human NYY vs CPU SEA | **58.3%** [57.4–59.3] | 2.99 / 3.50 | 9.1% | 16.4% |
| Human SEA vs CPU NYY | **40.4%** [39.4–41.3] | 3.76 / 2.85 | 15.7% | 8.6% |
| Human strong vs CPU weak | **91.1%** [90.6–91.7] | 2.24 / 7.67 | 1.1% | 22.6% |
| Human weak vs CPU strong | **9.2%** [8.6–9.7] | 8.55 / 2.25 | 21.8% | 1.0% |

NYY beats SEA 58–60% of the time whichever side it's on. The two orientations mirror each other (58.3% and 100 − 40.4 = 59.6%), which is another check that the human/CPU role makes no difference.

Stats do decide games: a strong club beats a weak one about 91% of the time. That's steeper than real baseball, where even the best team against the worst rarely wins more than about two-thirds of the time. And it's steeper even though the engine gets the direction of strikeouts wrong (2.4).

### 2.3 Outcome rates per plate appearance, against MLB

| Per PA | Average vs average | NYY vs NYY | MLB 2026 |
|---|---|---|---|
| Strikeout | 21.2% | 24.6% | 22.1% |
| Walk | 8.2% | 7.2% | 8.9% (+1.7% HBP) |
| Single | 14.9% | 14.7% | 14.2% |
| Double | 5.1% | 5.8% | 4.1% |
| Triple | **1.0%** | **1.0%** | 0.37% |
| Home run | 3.3% | 2.2% | 3.0% |
| Other outs | 46.3% | 44.5% | 45.6% |
| **Runs per team per game** | **4.05** | **3.32** | **4.48** |
| Half-innings scoreless | 77.0% | 80.4% | — |

Sources: 10,000 games per matchup. MLB from Baseball-Reference, 2026 per-team-game averages, divided by 37.84 PA. "Other outs" includes sacrifices and reaching on error. Hit-by-pitch doesn't exist in the engine.

**The per-PA rates are close to MLB, but runs are not.** The gap is base running:

- A single never scores a runner from second. In MLB that happens roughly 60% of the time.
- A double never scores a runner from first.
- There are no sac flies, no productive outs, no stolen bases and no hit-by-pitches.

Real lineups score even less (3.3), for two reasons:
- Each club throws its best starter for all 27 outs; NYY's and SEA's starters both have ERAs under 3.00.
- The strikeout bug (2.4) penalizes exactly the hitters a club bats at the top of its order.

### 2.4 Bug: strikeouts run backwards for disciplined hitters

`game-engine.ts:228` sets the strikeout batter modifier to `clamp(1 / discipline, 0.5, 2.0)`, and `resolveAtBat` then *divides* by it for every negative outcome (`:503`: `base × (1 / batterMods[key]) × pitcherMods[key]`). The two inversions cancel, so a hitter's strikeout rate is multiplied by `discipline`: the better his eye, the more he strikes out. Fly outs (`1/power`) and ground outs (`1`) go the intended way. Only strikeouts are double-inverted.

SERVICES.md §2 has the same double inversion, so the bug came from the spec.

Reproduction (league-average pitcher, a roll of 7, the real `resolveAtBat` over 10,000 evenly spaced draws). Save it as a `.ts` file in `apps/dice-baseball/backend/src/scripts/` and run it with `npx tsx`:

```ts
import { resolveAtBat, calculateBatterModifiers } from '../services/game-engine.js';
const pitcher = { era: 4, whip: 1.3, kPer9: 8.5, bbPer9: 3, hrPer9: 1.2 };
const base = { avg: 0.245, obp: 0.32, slg: 0.4, ops: 0.72, ab: 500 };
const kRate = (b: any) => { let k = 0; for (let i = 0; i < 10000; i++) if (resolveAtBat(b, pitcher, [3, 4], (i + 0.5) / 10000) === 'strikeout') k++; return k / 10000; };
kRate({ ...base, bb: 80, so: 70 });   // 0.329  (strikeout modifier 0.5)
kRate({ ...base, bb: 25, so: 150 });  // 0.126  (strikeout modifier 2.0)
```

The measured effect, averaged over 2d6:

| Hitter | Real K per PA | Engine K vs an average pitcher | Engine K vs Woo |
|---|---|---|---|
| Aaron Judge (124 BB, 160 SO) | 24.1% | 30.1% | 36.5% |
| Cody Bellinger (57 BB, 90 SO) | 14.0% | 28.4% | 34.2% |
| Amed Rosario (7 BB, 31 SO) | 16.5% | 13.8% | 16.8% |

In the engine, Rosario (.745 OPS) gets on base about as often as Bellinger (.814): 34.7% against 35.2%.

Fixing the direction alone (`--tune kfix`) has these effects:
- NYY mirror: 3.32 → 3.68 runs per team.
- Strong against weak: 91% → **99%**, a rout of 11.6 runs to 1.3. Correct stats stack on top of modifiers that already compound (batter × pitcher, up to 2× each).
- So the fix needs the stat damping in Option B.

### 2.5 The dice decide almost nothing

For a league-average batter against a league-average pitcher (exact, from `resolveAtBat`):

| 2d6 total | P(roll) | K | BB | 1B | 2B | 3B | HR | GO | FO | On base |
|---|---|---|---|---|---|---|---|---|---|---|
| 2 | 2.8% | 21.6% | 8.0% | 14.4% | 4.9% | 1.0% | 3.2% | 27.7% | 19.2% | 31.5% |
| 4 | 8.3% | 21.5% | 8.0% | 14.5% | 5.0% | 1.0% | 3.3% | 27.6% | 19.1% | 31.8% |
| 7 | 16.7% | 21.4% | 8.2% | 14.8% | 5.0% | 1.0% | 3.3% | 27.4% | 19.0% | 32.3% |
| 10 | 8.3% | 21.0% | 8.4% | 15.2% | 5.2% | 1.0% | 3.4% | 27.0% | 18.7% | 33.3% |
| 12 | 2.8% | 20.8% | 8.6% | 15.6% | 5.3% | 1.0% | 3.5% | 26.7% | 18.5% | 33.9% |

The simulated games show the same thing. In the NYY mirror, on-base rate goes from 29.9% on a 2 to 32.2% on a 12, out of 22,000 plate appearances at each extreme.

How much the dice and the stats each move the result:

- **Same draw, different roll.** For the same random draw, a roll of 12 instead of 2 changes the outcome **2.5%** of the time. Against a 7, a typical roll changes it **0.48%** of the time. **About one plate appearance in 200 turns out differently because of the dice.**
- **The variance split** (36 real NYY/SEA matchups, wOBA value of each plate appearance):
  - The uniform draw, pure luck that neither the dice nor the stats control, accounts for **99.5%** of the variance.
  - Stats account for 0.5% and the dice for 0.01%.
  - Of the part that isn't pure luck, **stats explain 97.4% and the dice 2.6%**.
- **Expected wOBA.** It moves from .310 on a roll of 2 to .334 on a 12. Across matchups it ranges from .230 to .401.
- **Lopsided rolls.** A 12 adds 1.6 points of on-base rate; a 2 takes away only 0.8. On average, then, the dice slightly favour the batter.

What this means for the game: the screen makes a show of the dice, but the result is really a hidden random draw. A high roll is barely better than a low one. That isn't dishonest under GAME-FEEL H1/H2: the faces shown are the server's faces, and the outcome is the server's outcome. But it does undercut the game's premise.

### 2.6 Smaller bugs

- **Triples ignore stats.** The engine works out about 0.6% for triples (base 0.005 × the pitcher's 1/(1.0 × 0.8) = 1.25). Then `applyDiceBias` floors every outcome at 0.01 (`game-engine.ts:458`), so every matchup gets 1.0%: weak or strong, Judge or Caballero. Triples come out 2.7 times the MLB rate (0.37%). Reproduction: every row of every table in this report shows 3B at 1.0%.
- **The bottom of the 9th is played with the home team ahead.** After the top of the 9th, `handleInningLogic` (`:586–594`) switches to the bottom half without checking the score. The game only ends after the first bottom-half plate appearance, through the walk-off check.

  Reproduction:

  ```ts
  const s = { inning: 9, isTopOfInning: true, outs: 3, scores: [2, 5], bases: [false, false, false], currentBatterIndex: 70 };
  handleInningLogic(s);
  // isGameOver: undefined, isTopOfInning: false
  ```

  Measured effect: 40% of games play that one extra home plate appearance (3,976 of 10,000 in the average mirror), worth 0.01–0.04 runs per game to the home team. It can never change the winner, but the extra roll is pointless, and any home run in it can't be a walk-off.
- **ERA doesn't matter.** `buildPitcherContext` never reads it, but the UI shows it on every pitcher card. The docs compute a `suppressionFactor` from ERA and then don't use it either.
- **Zero falls back to average.** A pitcher who allowed 0 HR is treated as league average (`hrPer9 || LEAGUE_AVG.hrPer9`, `:364`), and a hitter with 0 walks gets an average walk rate (`:348`). Only small samples are affected.

## 3. Game feel

Baseline, 10,000 games each:

| | Average vs average | NYY vs NYY | NYY vs SEA | Strong vs weak |
|---|---|---|---|---|
| Rolls per game (PA) | 80.9 | 79.7 | 77.1 | 80.3 |
| Lead changes per game | 0.56 | 0.46 | 0.46 | 0.45 |
| Winner trailed at some point | 41.1% | 35.7% | 35.8% | 35.2% |
| Winner came back from 3+ down | 9.2% | 6.7% | 5.9% | 7.2% |
| One-run games | 28.8% | 32.4% | 32.9% | 15.2% |
| Margin of 5 or more | 24.6% | 19.6% | 18.4% | 53.0% |
| Extra innings | 10.8% | 12.2% | 11.9% | 4.5% |
| Scoreless half-innings | 77.0% | 80.4% | 80.2% | 74.9% |

For a player, this means:
- About **40 rolls of your own per game**.
- A run in only about **one of your five half-innings**.
- **Fewer than one lead change per game**.

Close games are common because so few runs score, but very little happens along the way. The low lead-change and comeback numbers fit the play-test impression that once the CPU is ahead, the game is over.

## 4. Tuning options

All three options were simulated at 10,000 games per matchup through the same turn path:

- Options A and B are runtime patches of the `OUTCOMES` registry (`--tune`). The registry is mutable by design, so these patches change only the simulator process.
- Option C also needs one constant in `applyDiceBias`. It was run from a scratch copy of the backend with `× 0.05` changed to `× 0.25`. That edit was not committed.

| Measure | Today | A: strikeout fix | B: calibrated | C: B + louder dice |
|---|---|---|---|---|
| Runs per team per game, average mirror | 4.05 | 4.05 | **4.59** | 4.84 |
| Runs per team per game, NYY mirror | 3.32 | 3.68 | **4.44** | 4.68 |
| Shut out, NYY mirror | 12.6% | 10.9% | **6.0%** | 5.2% |
| Scoreless half-innings, NYY mirror | 80.4% | 78.8% | 73.9% | 72.9% |
| Human NYY vs CPU SEA, human wins | 58.3% | 58.0% | 52.1% | 52.1% |
| Human SEA vs CPU NYY, human wins | 40.4% | 42.1% | 47.6% | 47.6% |
| Human strong vs CPU weak | 91.1% | 99.0% | **84.2%** | 84.0% |
| Human weak vs CPU strong | 9.2% | 0.9% | **15.5%** | 16.5% |
| Lead changes per game, NYY mirror | 0.46 | 0.51 | 0.61 | 0.65 |
| Winner came from behind, NYY mirror | 35.7% | 38.7% | 43.7% | 45.1% |
| One-run games, NYY mirror | 32.4% | 30.6% | 28.2% | 28.2% |
| Disciplined vs free-swinger K rate | 32.8% / 12.5% | about 11% / 37% | 17.5% / 28.2% | 17.4% / 27.9% |
| Roll of 12 vs roll of 2 changes the outcome | 2.5% | 2.5% | 2.5% | **12.3%** |
| Share of the non-luck variance from dice | 2.6% | — | 7.4% | **68.4%** |
| On base on a 2 / 7 / 12 (average matchup) | 31.5 / 32.3 / 33.9% | same | 30.2 / 31.0 / 32.7% | 27.2 / 31.0 / 39.5% |

Two notes on the table:
- In column A, the strikeout rates for a disciplined hitter (80 BB / 70 K) and a free swinger (25 BB / 150 K) come from a run of the strikeout fix together with MLB base rates and base running, without damping. Option A alone wasn't run with `--analyze`.
- The 95% intervals are about ±1 point for win rates and ±0.06 for runs per game.

**Option A: fix the strikeout bug and nothing else.** This changes the `strikeout.batterModifier` in `OUTCOMES` to `clamp(disciplineModifier, 0.5, 2.0)`. It's correct, but on its own it makes stats far too decisive (99/1 between strong and weak) and barely raises scoring. **Don't ship it alone.**

**Option B: calibrated (`--tune calibrated`). Recommended.** All of these changes are in the `OUTCOMES` registry:
- **The strikeout fix**, as in Option A.
- **Stat damping.** Every batter and pitcher modifier `m` becomes `m^0.4`. The clamps stay as they are and are applied before the damping. Better players still help, but the multiplied modifiers no longer add up to a rout.
- **Base probabilities refit to MLB 2026 per-PA rates:**
  - HR .030
  - 3B .00296 (.0037 before the engine's ×1.25)
  - 2B .0366 (.0407 before its ×1.11)
  - 1B .135
  - BB .0888
  - K .2215
  - GO .25
  - FO .2063
- **Base running.** A single scores a runner from second, and a double scores a runner from first. These are MLB's most common extra bases, and they're what closes the scoring gap.

The result:
- Scoring lands on MLB's 4.48 (4.4–4.6).
- Shutouts drop to about 6%.
- There are about 30% more lead changes.
- The better club still wins clearly but not always (84% for strong against weak, 52–48 for NYY against SEA).

Shipping this would also mean fixing the triple floor (lower the `Math.max(0.01, …)` floor in `applyDiceBias` to something like 0.001). Otherwise triples stay at 1.0% whatever the stats.

**Option C: Option B plus louder dice.** This uses Option B's settings and changes `applyDiceBias` from `× 0.05` to `× 0.25`. A roll of 12 then puts a league-average hitter on base 39.5% of the time, against 27.2% on a 2, and the roll changes about one plate appearance in eight between the extremes. Across real matchups, the dice now explain 68% of the non-luck variance, against 32% for stats. That's the documented 60/40 the other way round. To land closer to 60/40 stats-first, a shift of about 0.15 should do it, but that wasn't run with Option B.

The trade-offs:
- Because high rolls move more mass than low rolls, average scoring rises (4.68 for the NYY mirror). The base rates would need a small refit, or the shift should be made symmetric. Either is a one-line change in `applyDiceBias`.
- Team-strength results barely move, because dice favour both sides equally.
- Option C is the one to choose if the dice should *feel* like they matter, which is the game's premise and what the GAME-FEEL tease-and-payoff design leans on.

## 5. Where the docs and the code disagree

| # | Docs say | Code does |
|---|---|---|
| 1 | The app's `CLAUDE.md` ("Stats Weighting Balance") and `SPEC-V2.md` (open question 1): about **60% stats, 40% dice** | Measured, of the non-luck variance: 97% stats, 3% dice. Per PA, 99.5% is the hidden uniform draw. |
| 2 | `CLAUDE.md` ("Changing Stats Weighting"): `applyDiceBias` shift "currently 15%"; SERVICES.md §2: `× 0.15`, "Max 7.5% shift" | `× 0.05` (`game-engine.ts:426`). The comment says "max 5% shift", but the real maximum is 2.5% (`|bias|` ≤ 0.5). |
| 3 | SERVICES.md §2: base probabilities "derived from 2d6" (HR .055, 3B .055, 2B .083, 1B .222, BB .083, K .055, GO .278, FO .167) | HR .028, 3B .005, 2B .046, 1B .150, BB .083, K .217, GO .278, FO .193. These are MLB-like, not 2d6. The code comment still says "derived from 2d6 dice distribution" (`:280`). |
| 4 | SERVICES.md: batter modifiers `single hit×0.9`, `double hit×power×0.8`, `triple power×1.2`, `homeRun power×1.5`, `walk discipline×1.1` | `single hit`, `double hit×power`, `triple power`, `homeRun power×1.2`, `walk discipline` |
| 5 | SERVICES.md: positive outcomes use `batterMod × (1 / pitcherMod)` | Code uses `batterMod × pitcherMod`. Given how the pitcher modifiers are defined, **the code is right and the doc's formula would reward good pitchers with more hits**. |
| 6 | SERVICES.md: computes an ERA `suppressionFactor` | It isn't computed in the code (and the doc doesn't use it either). ERA has no effect. |
| 7 | SERVICES.md: walk/strikeout rate defaults apply only when `ab = 0` | Code also falls back when walks or strikeouts are 0 (`|| 0.08`, `|| 0.2`) |
| 8 | SERVICES.md and code both: strikeout `1/discipline`, then divided again | Both carry the double inversion (2.4). The bug came from the spec. |
| 9 | The `CLAUDE.md` engine tests list "biases toward good outcomes on high dice rolls" | It's true, but by a 2.4-point on-base swing between a 2 and a 12 (2.5). |

## 6. Recommendations

1. **Fix the strikeout direction** (`game-engine.ts:228`) and **the triple floor** (`:458`), but only together with stat damping (Option B). The fix alone makes stats decisive.
2. **Fix the end of the top of the 9th**: in `handleInningLogic`, end the game when the home team leads after three outs in the top of the 9th or later. It doesn't change balance; it removes a pointless roll.
3. **Adopt Option B** as the new baseline, then **decide how loud the dice should be** (Option C or a smaller shift). Make the dice shift symmetric whichever way you go.
4. **Update the docs** (`CLAUDE.md`, SERVICES.md §2) to match the code afterwards, including how stats and dice actually split the result. Keep `balance-sim.ts` as the check: rerun it after any balance change and paste the numbers into the PR.
5. **Pin balance with a test.** A short seeded run of the average mirror (for example 500 games) could assert that runs per team fall in [4.0, 5.0] and the home win rate in [45%, 55%]. That catches regressions like the strikeout bug.

## Open questions

1. **How often should a player beat the CPU in Arcade mode?** Today the CPU is a random real club, so the human's chances depend on the two clubs (40–60% for the fixtures). Should Arcade lean toward the player, say 55–65%? If so, the clean levers are:
   - which club the CPU fields (a weaker club, or its second starter)
   - a CPU-only stat multiplier

   The dice shouldn't be the lever; GAME-FEEL's honesty rules make a tilted roll a bad idea.
2. **Do we want difficulty levels?** For example:
   - Rookie: the CPU fields a below-average club.
   - Pro: a random club.
   - All-Star: the CPU picks the best club available.

   All three settings stay in the engine; the browser still only displays server results.
3. **Dice or stats first?** Should the dice decide about as much as the stats (Option C), or should the player's team-building matter most (Option B with a small shift)? That's the 60/40 question.
4. **Home advantage.** Real baseball gives the home team a small edge, and the engine gives none. In CPU games the human is always home, so adding one would favour the player.
5. **Bullpens.** Starters pitch all nine innings. Two elite starters facing each other is a large part of why real-club games score so little. Should starters tire (the fatigue stub) or hand over to an average reliever after about 25 batters?
6. **Did the play-test really never score?** A shutout in five straight games is a 1 in 10,000 to 1 in 40,000 event in this engine, so it's worth checking the production data. This query lists completed CPU games from the human's side:

   ```sql
   select count(*) as games,
          avg((game_data->'state'->'scores'->>1)::int) as human_runs,
          avg((game_data->'state'->'scores'->>0)::int) as cpu_runs,
          sum(((game_data->'state'->'scores'->>1)::int > (game_data->'state'->'scores'->>0)::int)::int) as human_wins,
          sum(((game_data->'state'->'scores'->>1)::int = 0)::int) as human_shutouts
   from game_sessions
   where game_data->>'opponent' = 'cpu' and game_data->>'endReason' = 'completed';
   ```

   It's also worth checking whether any home-roster slot has `playerData` = null (`game_data->'homeTeam'->'roster'`). A missing player silently plays with league-average stats (`game-service.ts:483`). And it's worth knowing which clubs those games used: a custom team from the team builder could be much weaker than a club lineup.
