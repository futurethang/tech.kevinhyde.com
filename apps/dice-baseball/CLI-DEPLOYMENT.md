# CLI runbook

Commands for running, deploying and operating Dice Baseball. Architecture and
environment variables are in `DEPLOYMENT.md`.

Tools: `vercel`, `supabase`, `pnpm`, `npm`. Vercel commands run from the
**repo root** (where `.vercel/` links the `dice-baseball` project).

## Local development

```bash
cd apps/dice-baseball
make install
cp backend/.env.example backend/.env    # set JWT_SECRET and Supabase values
cp frontend/.env.example frontend/.env  # optional: enables Realtime locally
make dev                                # API :3001, app http://localhost:5173
```

Without a database, run the API with `DATA_STORE=memory` (data is lost on
restart; MLB stats fall back to league averages):

```bash
cd apps/dice-baseball/backend
DATA_STORE=memory JWT_SECRET=dev npm run dev
```

## Tests

```bash
cd apps/dice-baseball
make test     # backend unit + integration
make e2e      # two-player Playwright scenarios; starts both servers, in-memory store
```

## Database

```bash
cd apps/dice-baseball/supabase
supabase link --project-ref <ref>   # once; asks for the database password
supabase migration list             # what's applied remotely
supabase db push                    # apply pending migrations
```

Load MLB players (backend env pointing at the project):

```bash
cd apps/dice-baseball/backend && npm run sync:demo
```

## Environment variables

```bash
# from the repo root; repeat per environment (preview / production)
openssl rand -base64 48 | vercel env add JWT_SECRET preview
vercel env add SUPABASE_URL preview
vercel env add SUPABASE_SERVICE_KEY preview
vercel env add VITE_SUPABASE_URL preview
vercel env add VITE_SUPABASE_PUBLISHABLE_KEY preview
vercel env ls
```

## Deploy

```bash
vercel build && vercel deploy --prebuilt --target=preview   # preview, built locally
# or
vercel deploy --target=preview              # preview, built on Vercel
```

Check a deployment:

```bash
curl -fsS https://<deployment-url>/api/health
vercel logs <deployment-url>
```

Promote a verified preview to production:

```bash
vercel promote <deployment-url>
```

Roll back by promoting the previous production deployment (`vercel ls` lists them).
