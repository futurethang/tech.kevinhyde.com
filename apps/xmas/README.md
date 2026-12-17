# Christmas escape room clues (`/xmas`)

Four teams each get a printed QR card. The code opens that team's page, which
hides a clue behind a reveal effect. Clues are written on the day from a
phone, in a passphrase-protected editor, and go live without a deploy.

This is deliberately **not** in `apps-manifest.json`: it must not appear in the
showcase.

## Permanent URLs — do not change after printing

| Team | Page |
| ---- | ---- |
| A | https://tech.kevinhyde.com/xmas/a-tpu4cq |
| B | https://tech.kevinhyde.com/xmas/b-u4pg84 |
| C | https://tech.kevinhyde.com/xmas/c-p3v8m2 |
| D | https://tech.kevinhyde.com/xmas/d-jn225b |

Editor: https://tech.kevinhyde.com/xmas/p6qnsp3sp239tgzj75b8dyqd/edit

Printable cards: [`qr-sheet.pdf`](./qr-sheet.pdf) (US Letter, print at 100%).
The editor's **Print QR sheet** button produces the same sheet.

## The editor

The editor is the "Four paths to the lock" diagram: four team lanes from the
puzzle piece to the shared 4-digit lock. Tap any step to write in it.

- Every step has its fields (picture 1, hiding spots, password, UV clue,
  rebus words, day of Christmas) and a private notes box. They save as you
  type, field by field, so two phones editing different steps don't clash.
- **Scan the QR** opens that team's rub-off clue (title, text, photo,
  published). The effect is fixed per team and shown, not chosen. This one still saves only when you press **Save**, so a team
  never loads a half-written clue.
- **Solve the rebus** can swap the whole rebus with another team, for trying
  which rebus goes with which path.
- **Count it in the song** picks the day of Christmas; the lock at the bottom
  shows the combination it makes.
- Below the diagram, "What each team needs" lists everything per team.

The game plan is stored in Redis under `xmas:game`, behind the passphrase. It
is never sent to team pages. If the API has not been redeployed since the
editor changed, the plan saves to the browser instead (a yellow note says
so) and moves to the server on the first visit after the redeploy.

The Vercel project is deployed from the command line, not on every push, so
after a change under `apps/xmas/` run `vercel deploy --prod` from this folder.

Add `?fx=steam`, `?fx=frost`, `?fx=scratch` or `?fx=candle` to a team URL to
try any effect. `?gl=0` forces the Canvas 2D fallback.

## How a team page behaves

- Each team's page always uses its own reveal effect: **A** misty window,
  **B** frosty window pane, **C** lottery scratch-off, **D** lemon-juice paper
  and flame. It is set in `game.mjs` (`REVEAL`), not in the editor, so the
  clue written for a team always shows under that team's effect.

- The cover never leaves by itself. Teams uncover the clue (and its photo, if
  there is one) only where they rub, scratch or warm it.
- The page shows no words at all until the clue is uncovered: no team name,
  no letter, no instructions. Working out that the screen must be touched is
  part of the puzzle. The tab title is just "Christmas".
- A small round button in the bottom-right corner puts the cover back.
- There is no sound.
- The steamy window mists over again lightly where it was wiped, but never
  enough to hide the clue.
- Text and photo are sized to fit one screen, because the page cannot scroll
  under the cover. Very long clues get small type; keep them short.
- A keyboard and screen-reader button, "Show the clue without the effect",
  removes the cover. It is invisible until focused.

## How it is put together

tech.kevinhyde.com is GitHub Pages, which can only serve static files, so
there are two halves:

| Half | Where | Hosted on |
| ---- | ----- | --------- |
| Pages (team pages, editor) | `site/src/pages/xmas/`, `site/src/xmas/` | GitHub Pages, with the rest of the site |
| Clue API and storage | `apps/xmas/` (this folder) | Vercel project + Upstash Redis |

- `xmas.config.mjs` holds the slugs, the editor path and the API address. The
  Astro pages read it at build time and the API reads it at run time. It is
  never bundled into browser code.
- A team page reads its slug from the address bar and calls
  `GET /api/clue?slug=…`. The API returns that one team's clue, or the
  placeholder if it is not published. There is no endpoint that lists clues
  without the passphrase.
- The editor calls `/api/admin` with the passphrase on every request. The API
  compares it with the `XMAS_EDIT_KEY` environment variable. The browser keeps
  it in `localStorage` after the first entry.
- Clue responses are sent `Cache-Control: no-store`, so a save shows on the
  next page load.
- Photos are shrunk in the browser (longest side 1280 px, JPEG) and stored in
  Redis alongside the text.
- The API has no npm dependencies and no build; it talks to Upstash over REST.

The printed QR codes only depend on the GitHub Pages half. If the Vercel
project ever gets a different address, change `API_BASE` in `xmas.config.mjs`
and push; the cards stay valid.

## One-time setup (about five minutes)

Do this after the code is on `main`.

1. **Create the Vercel project.** vercel.com → **Add New… → Project** → import
   `futurethang/tech.kevinhyde.com`. Set **Project Name** to `kh-xmas-clues`,
   **Root Directory** to `apps/xmas`, **Framework Preset** to `Other`.
   Click **Deploy**.
2. **Add the store.** In the new project: **Storage** tab → **Create
   Database** → **Upstash** → **Redis** → free plan → **Create**, and connect
   it to this project (all environments). This injects `KV_REST_API_URL` and
   `KV_REST_API_TOKEN`; there are no keys to copy.
3. **Set the passphrase.** **Settings → Environment Variables** → add
   `XMAS_EDIT_KEY` with a passphrase of your choice → **Save**.
4. **Redeploy** so the new variables take effect: **Deployments** → `⋯` on the
   latest → **Redeploy**.
5. **Check the address.** **Settings → Domains** should show
   `kh-xmas-clues.vercel.app`. If Vercel gave it a different name, put that in
   `API_BASE` in `xmas.config.mjs` and push to `main`.
6. Open the editor URL above, enter the passphrase, and scan each card.

## Local development

```bash
# API on :3939, clues kept in memory
XMAS_EDIT_KEY=test XMAS_DEV_MEMORY=1 node apps/xmas/dev-server.mjs
```

```bash
# Pages (point API_BASE at http://localhost:3939 while testing; do not commit that)
pnpm --filter=site dev
```

```bash
# Regenerate qr-sheet.pdf (needs Playwright; see the script header)
node site/scripts/xmas-qr-pdf.mjs
```

## Files

```
apps/xmas/
  xmas.config.mjs     slugs, editor path, API address
  api/clue.js         GET one team's clue
  api/admin.js        editor: read all, save one (passphrase required)
  api/_lib.js         Redis, auth, CORS
  qr-sheet.mjs        QR sheet markup, shared by editor and PDF script
  qr-sheet.pdf        the printable sheet
  dev-server.mjs      local stand-in for Vercel
site/src/pages/xmas/
  [slug].astro        team page (one static copy per slug)
  [secret]/edit.astro editor
site/src/xmas/
  team.js, team.css   team page behaviour and look
  edit.js, edit.css   editor
  text.js             bold parsing; rasterises the clue for the shaders
  reveal/             engine.js (WebGL2), the four effects, drops.js (water), fallback2d.js
```
