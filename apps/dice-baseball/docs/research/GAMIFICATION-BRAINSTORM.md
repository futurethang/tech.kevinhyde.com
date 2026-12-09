# Gamification brainstorm (December 2026)

Notes from the design conversation that led to the manager update
([`../ARCADE-MANAGER.md`](../ARCADE-MANAGER.md)). Kept so the directions not
taken are not lost.

## Starting point

The balance research found the dice explain about 2.6% of what decides a game:
the roll is decoration. Any interactive element therefore has to visibly change
either the result or the player's wallet, or it will be learned as decoration
too. With about 38 plate appearances a side, interaction belongs in 3 to 6 big
moments a game, not every at-bat.

## Ideas considered

**Inside an at-bat**
- Pitch guess (fastball / breaking / off-speed against a hidden pick). Fair in
  PvP, no timing involved. *Not built; the best candidate for friend games.*
- Timed swing, from the `bat-swing` prototype. *Built as the timing call.*
- Roll three dice, keep one. Makes the dice themselves a decision.
- Push your luck: spend a token to reroll.
- Base-running and defence gambles with the odds shown.

**Manager cards**: a small hand of one-use tactics brought into each game.
*Deferred: this is the "Dugout tricks" slot.*

**Longer-term systems**
- Bounties and daily challenges; cosmetics (dice skins, ballparks, Riso print
  variants); player cards that collect stamps for what they did for you.
- A daily featured matchup using the day's real MLB games.
- Gauntlet runs. *Built in a contained form as the nine-stage pennant chase.*

## Two bigger forks, set aside

**A Balatro-style run.** Staff and ballpark cards as persistent modifiers,
training cards, boss teams with a quirk, gate receipts with interest.

**A Magic-style collection.** Packs of player cards, a duel between two
players' collections, deck draw as the randomness.

Both were set aside for scope: an ever-growing card library is a different,
much larger project. They can share one structure if revisited: a run you build
per session, and a collection that persists and feeds it.

## Market notes

- Dice-and-poker baseball roguelikes already exist (Dugout Dice on iOS; Walk-Off
  199X and Diamond-Die on Steam). A plain reskin would be crowded.
- Baseball Highlights: 2045 (board game, 2015) is a baseball deck-builder where
  played cards earn revenue for free agents.
- MLB The Show Mobile (May 2026) owns licensed collect-and-battle with paid packs.
- MLB Showdown (2000 to 2006, cards plus a 20-sided die) is the closest ancestor
  of this game and has no successor.
- The gap: a Showdown-style duel with a run structure and a strong print look.

## Risks to keep in mind

- Real players on collectible cards need an MLBPA licence if anything is sold.
- Paid random packs and the roadmap's $1 to $5 wagers fall under gambling and
  loot-box rules. Earn-only currency avoids this.
- Purchasable boosts in PvP are pay-to-win.
- Client-graded skill is only acceptable against the computer.
