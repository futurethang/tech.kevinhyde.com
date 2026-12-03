# Dice Baseball - common tasks. See DEPLOYMENT.md for the full picture.
# Vercel commands run from the repo root, where the project is linked.

ROOT := $(shell git rev-parse --show-toplevel)

.PHONY: help install dev dev-backend dev-frontend test e2e build db-diff db-push mlb-demo mlb-full preview health

help:
	@echo "make install        Install backend + frontend dependencies"
	@echo "make dev            Run API (:3001) and frontend (:5173); needs backend/.env"
	@echo "make test           Backend unit + integration tests"
	@echo "make e2e            Two-player Playwright scenarios (in-memory store)"
	@echo "make build          Production builds of the API bundle and frontend"
	@echo "make db-diff        List migrations and whether the linked Supabase project has them"
	@echo "make db-push        Apply pending migrations to the linked Supabase project"
	@echo "make mlb-demo       Load demo MLB players into Supabase"
	@echo "make preview        Build and deploy a Vercel preview"
	@echo "make health URL=... Check /api/health of a deployment"

install:
	cd backend && npm ci
	cd frontend && pnpm install --ignore-workspace --frozen-lockfile

dev:
	$(MAKE) -j 2 dev-backend dev-frontend

dev-backend:
	cd backend && npm run dev

dev-frontend:
	cd frontend && pnpm dev

test:
	cd backend && npm test

e2e:
	cd frontend && pnpm e2e:matrix

build:
	cd backend && npm run build
	cd frontend && pnpm build

db-diff:
	cd supabase && supabase migration list

db-push:
	cd supabase && supabase db push

mlb-demo:
	cd backend && npm run sync:demo

mlb-full:
	cd backend && npm run sync:full

preview:
	cd $(ROOT) && vercel deploy --target=preview

health:
	@test -n "$(URL)" || (echo "usage: make health URL=https://..." && exit 1)
	curl -fsS "$(URL)/api/health" && echo
