# Dice Baseball

A two-player dice baseball game PWA. Roll dice and play ball!

## How to Play

1. Roll two dice - the total determines the result
2. Take turns batting (Visitor vs Home team)
3. 3 outs ends your half-inning
4. Play 9 innings to determine the winner!

## Dice Chart

| Roll | Result |
|------|--------|
| 2 | Home Run! |
| 3 | Triple |
| 4 | Walk |
| 5 | Single |
| 6 | Ground Out |
| 7 | Fly Out |
| 8 | Ground Out |
| 9 | Single |
| 10 | Double |
| 11 | Strikeout |
| 12 | Home Run! |

## Features

- Mobile-first PWA (installable)
- Visual baseball diamond with runners
- Full scoreboard with inning-by-inning tracking
- Works offline once loaded

## Game Feel

Every roll plays like a slot-machine pull at a ballpark: the dice spin as
reels, stop with a tease, and pay out with organ, crowd, ink and confetti.

- Principles and decision log (the source of truth): `docs/GAME-FEEL.md`
- Each sound cue, its brief and a generation prompt: `docs/SOUND-CUE-SHEET.md`
- **FX Lab** at `/lab`: stage any moment (walk-off, grand slam, strikeout to
  escape a jam…) on the real field and audition every sound. No sign-in.
- `cd frontend && npm test` runs the show director's unit tests

## Architecture & Contracts

- Hosting (Vercel + Supabase) and how games sync: `DEPLOYMENT.md`
- Commands: `CLI-DEPLOYMENT.md`

- Local architecture baseline: `docs/LOCAL-ARCHITECTURE.md`
- REST contracts (socket events there are historical): `docs/LOCAL-CONTRACTS.md`
- Visual two-player autoplay harness: `docs/UX-AUTOPLAY.md`
