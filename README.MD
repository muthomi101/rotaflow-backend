# Rotaflow Backend

REST API for multi-tenant workforce scheduling: organizations register an
admin, manage employees, roles and leave, generate deterministic dated
schedules with per-role coverage minimums, and publish them as the record
of record.

## Features

- Organization registration and login (bcrypt-hashed passwords, JWT bearer
  tokens, `ADMIN` / `MANAGER` roles, DB-backed token revocation)
- Organization-scoped CRUD for users, employees, workforce roles and
  employee leave (availabilities)
- Dated schedule periods (DRAFT → PUBLISHED, max 366 days, non-overlapping
  per organization) with deterministic generation: per-day role coverage
  minimums, leave and rest rules, cross-period fairness seeding
- Publish lock with published-history protection (no edits, deletions or
  master-data changes that rewrite a published schedule)
- Offset-paginated list endpoints (`{ data, total, page, limit }`)
- Health endpoints (`/health/live`, `/health/ready`), Swagger/OpenAPI docs
  in non-production environments, rate limiting on auth and generation

## Tech stack

- Node.js 22 (engines `>=20`), TypeScript (strict)
- Express 5, Prisma 6 with PostgreSQL 16
- Zod 4 validation with strict schemas on every body and UUID params
- Vitest + Supertest, Docker Compose, GitHub Actions CI

## Quick start

Copy the example env and fill in real values — secrets have **no**
code-level defaults; the app fails fast at startup without them:

```bash
cp .env.example .env
# generate a JWT secret: openssl rand -hex 32
```

### Option A: Docker (dev)

Starts PostgreSQL, runs migrations, and serves the API with hot reload:

```bash
docker compose -f docker-compose.yaml -f docker-compose.dev.yaml up
```

Add `--profile test` to also start the disposable test database.
Production shape (db + one-off migrate job + slim runtime image):

```bash
docker compose up -d --build
```

### Option B: local Node

```bash
docker compose up -d db     # PostgreSQL on POSTGRES_PORT (default 5432)
npm install                 # postinstall runs `prisma generate`
npm run db:deploy           # apply migrations (CI/prod path)
npm run dev                 # tsx watch on PORT (default 5000)
```

Verify with `curl http://localhost:5000/health/live`.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string used by Prisma |
| `JWT_SECRET` | yes | Signs tokens. Production: ≥32 chars, non-placeholder (`openssl rand -hex 32`) |
| `POSTGRES_PASSWORD` | compose | Password for the compose `db` service |
| `PORT` | no | Default `5000` (1–65535) |
| `NODE_ENV` | no | `development` (default) \| `test` \| `production` |
| `CORS_ORIGINS` | no | Comma-separated allowed browser origins |
| `TRUST_PROXY_HOPS` | no | Trusted reverse-proxy hops (default 0); set to 1 behind a single proxy (e.g. Render) |
| `POSTGRES_PORT` / `TEST_DB_PORT` | compose | Host ports for db / test-db — override when worktrees run side by side |
| `TEST_DATABASE_URL` | tests | Disposable test database; integration suites skip when unset |

## API overview

All routes are under `/api` and (except register/login) require
`Authorization: Bearer <JWT>`. Every query is organization-scoped: a token
used against another organization's path gets 403. List endpoints accept
`?page=&limit=` (default 1/25, max limit 200) and return
`{ data, total, page, limit }`.

| Area | Routes |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password` |
| Organization | `GET` / `PATCH /api/organizations/:organizationId` |
| Users (ADMIN) | `GET`, `POST /api/organizations/:organizationId/users`, `PATCH …/users/:userId` |
| Employees | CRUD under `/api/organizations/:organizationId/employees`, plus `…/:id/availabilities` (leave) |
| Roles | CRUD under `/api/organizations/:organizationId/roles` |
| Schedule periods | CRUD under `/api/organizations/:organizationId/schedule-periods`; `POST …/:periodId/generate`, `POST …/:periodId/publish`, `GET …/:periodId/assignments` |
| Health | `GET /health/live`, `GET /health/ready` (alias `GET /health`) |

Swagger UI is available at `/api-docs` in development/test only — it is
never mounted in production.

### Schedule generation and publishing

- Generation is deterministic (same inputs → same roster) and atomic: it
  either persists a complete work/rest assignment for every employee and
  day, or fails with 422 listing the per-day/role coverage it could not
  meet and persists nothing.
- Publishing requires that complete, in-range schedule (never empty,
  never stale after a date edit, never below coverage minimums) and then
  locks the period: no regeneration, edits, deletion, or employee/role
  master-data changes that would rewrite published history.

## Testing

Integration suites run against a real PostgreSQL test database (shared,
truncated between tests, files run sequentially). Start it and migrate:

```bash
docker compose -f docker-compose.yaml -f docker-compose.dev.yaml --profile test up -d test-db
DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate deploy
npm test                    # unit + integration
npm run test:unit
npm run test:integration
```

Full local verification:

```bash
npm run typecheck && npm run lint && npm run format:check && npm test
```

## Project structure

```text
src/
  server.ts            boot, DB-connect retry, graceful shutdown
  app.ts               Express app factory (tests import createApp)
  config/              env validation (fail-fast) and Prisma singleton
  routes/              route modules with Swagger annotations
  controllers/         HTTP handlers; throw HttpError, query org-scoped
  services/            auth and the deterministic scheduling engine
  middleware/          requireAuth / requireRole / organizationScope, validate, errorHandler
  validation/          Zod schemas (strict bodies, UUID params)
  swagger/             OpenAPI setup (mounted outside production)
prisma/                schema + reviewed migrations
tests/                 unit and integration suites (Vitest + Supertest)
```
