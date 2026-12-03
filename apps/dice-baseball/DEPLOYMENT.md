# Deployment

Dice Baseball runs entirely on **Vercel** (frontend + API) with **Supabase**
(Postgres + Realtime). There is no long-running server.

```
browser ──HTTPS──▶ Vercel
                    ├─ static SPA (frontend/dist)
                    └─ /api/*  ─▶ one Node function = the Express app (backend/)
                                     │  secret key
                                     ▼
                                  Supabase Postgres  (users, teams, games, moves, MLB players)
                                  Supabase Realtime  ◀─ "game changed" broadcast
browser ◀──WebSocket (publishable key)── Realtime: broadcast + presence
```

## How a game stays in sync

- **Turns are REST.** `POST /api/games/:id/roll` rolls server-side, applies the
  at-bat and saves the game as one write guarded by a `version` column, so two
  requests can never both apply the same turn (the loser gets `409`).
- **The opponent is told to refetch.** After every change the API broadcasts
  `{ version }` on the Realtime channel `game:<id>`. Clients refetch
  `GET /api/games/:id` and replay any plays they haven't shown (the game keeps
  its last 20 plays). The broadcast carries no game data, so a spoofed message
  can only cause a harmless refetch.
- **Polling is the fallback.** Clients poll every 10s while Realtime is
  connected and every 2s without it, so the game still works if Realtime is down.
- **Disconnects.** Realtime Presence shows the opponent leaving immediately.
  Each client also sends `POST /api/games/:id/heartbeat` every 5s; a player
  silent for 60s forfeits, enforced server-side on the opponent's next heartbeat.

Code: `backend/src/services/game-service.ts` (`playTurn`, `heartbeat`),
`backend/src/services/realtime.ts`, `frontend/src/services/gameSync.ts`.

## Layout on Vercel

| Setting | Value |
|---|---|
| Project | `dice-baseball` (scope `kphydes-projects`), linked at the repo root |
| Root directory | `apps/dice-baseball/frontend` |
| Include files outside root | on (the function imports `../backend`) |
| Config | `frontend/vercel.json` (install/build commands, rewrites) |
| Function | `frontend/api/index.js` → re-exports `backend/dist/app.js` |
| Git integration | none: deploys are made with the CLI |

The backend is bundled by esbuild (`backend/build.mjs`), which inlines
`contracts/`. npm dependencies stay external and are traced from
`backend/node_modules` into the function.

## Environment variables

Set with `vercel env add` (never commit them). Preview and Production each need
their own values.

| Name | Used by | Notes |
|---|---|---|
| `JWT_SECRET` | API | Required; the API refuses to start without it. Long random value. |
| `SUPABASE_URL` | API | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_KEY` | API | Secret key (`sb_secret_…`). Server only. |
| `VITE_SUPABASE_URL` | frontend build | Same URL; enables Realtime |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | frontend build | Publishable key (`sb_publishable_…`); public by design |

`DATA_STORE` defaults to `supabase`; `memory` is refused in production.

## Database

Migrations live in `supabase/supabase/migrations/` (the CLI project is
`supabase/supabase/config.toml`, run commands from `supabase/`).

- `20261203120000_app_persistence.sql` adds what the API stores (password
  hash, JSONB rosters, versioned game snapshots, presence) and revokes table
  access from `anon`/`authenticated`: the browser never reads tables, and the
  publishable key ships in the bundle.
- MLB players come from the MLB Stats API: `npm run sync:demo` (a handful) or
  `npm run sync:full` in `backend/` with Supabase env vars set.

Free-tier Supabase projects pause after a week without activity. A paused
project makes every API call fail; restore it from the dashboard.

## GitHub Pages

The old URL `tech.kevinhyde.com/apps/dice-baseball/` no longer serves the app.
`pages-redirect.url` in this folder holds the new URL; the Pages workflow
publishes a redirect there plus a `sw.js` that unregisters the old service
worker, so installed copies stop serving the stale bundle.

See `CLI-DEPLOYMENT.md` for the commands.
