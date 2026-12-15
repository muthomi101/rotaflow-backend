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
- Health endpoints (`/health/live`, `/health/ready`) and interactive API
  docs (Scalar, always mounted — see [Documentation](#documentation)),
  rate limiting on register/login and schedule generation

## Tech stack

- Node.js 22 (engines `>=22`), TypeScript (strict, ESM)
- Express 5, Prisma 7 with PostgreSQL 16
- Scalar API reference (`@scalar/express-api-reference`) rendered from the
  OpenAPI document served at `/openapi.json`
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

Then register an organization (note the returned `token` and
`organization.id`), create a period, generate, and publish:

```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Jane Admin","email":"jane@example.com","password":"strong-password","nationalId":"ORG-1","phoneNumber":"+254700000000","organizationName":"Acme Ltd","departmentName":"Operations"}'

curl -X POST http://localhost:5000/api/organizations/ORG_ID/schedule-periods \
  -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"January 2026","startDate":"2026-01-01","endDate":"2026-01-28"}'

curl -X POST http://localhost:5000/api/organizations/ORG_ID/schedule-periods/PERIOD_ID/generate \
  -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" -d '{}'

curl -X POST http://localhost:5000/api/organizations/ORG_ID/schedule-periods/PERIOD_ID/publish \
  -H "Authorization: Bearer TOKEN"
```

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string used by Prisma |
| `JWT_SECRET` | yes | Signs tokens. Production: ≥32 chars, non-placeholder (`openssl rand -hex 32`) |
| `POSTGRES_PASSWORD` | compose | Password for the compose `db` service |
| `PORT` | no | Default `5000` (1–65535) |
| `NODE_ENV` | no | `development` (default) \| `test` \| `production` |
| `CORS_ORIGINS` | no | Comma-separated allowlist of cross-origin browser origins. Unset/empty allows no cross-origin requests (same-origin requests, including the Scalar docs, are always allowed). Set real deployed origins only here / in hosting env — never hardcoded in code |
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

### Schedule generation and publishing

- Generation is deterministic (same inputs → same roster) and atomic: it
  either persists a complete work/rest assignment for every employee and
  day, or fails with 422 listing the per-day/role coverage it could not
  meet and persists nothing.
- Publishing requires that complete, in-range schedule (never empty,
  never stale after a date edit, never below coverage minimums) and then
  locks the period: no regeneration, edits, deletion, or employee/role
  master-data changes that would rewrite published history.

## Documentation

Interactive API documentation is rendered with [Scalar](https://scalar.com/)
from the OpenAPI document the server itself serves (OpenAPI 3.1.0) — there is
no separately hosted or generated copy to drift out of sync:

- **Interactive reference:** `http://localhost:5000/api-reference` — browsable
  reference with a built-in client. Click **Authorize** and paste the JWT
  from register/login; protected operations declare the `bearerAuth` scheme.
  (Scalar loads its frontend bundle from the jsDelivr CDN, so the browser
  needs internet access to render it.)
- **Raw OpenAPI document:** `http://localhost:5000/openapi.json` — for
  client/codegen tooling.
- **Legacy URL:** `/api-docs` (the former Swagger UI path) returns a `301`
  redirect to `/api-reference`.

The docs are mounted in every environment, including production. The spec's
source of truth is `src/openapi/spec.ts`, a hand-maintained TypeScript object
transcribed from the routes, Zod schemas, auth middleware, controllers, and
Prisma schema; `src/openapi/setupDocs.ts` mounts it. Update it in the same
change whenever endpoints, payloads, or status codes change —
`tests/unit/docs.test.ts` guards against drift (documented paths must match
the mounted routes, every `$ref` must resolve, and protected/public
operations must declare the right security).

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
  routes/              route modules
  controllers/         HTTP handlers; throw HttpError, query org-scoped
  services/            auth and the deterministic scheduling engine
  middleware/          requireAuth / requireRole / organizationScope, validate, errorHandler
  validation/          Zod schemas (strict bodies, UUID params)
  openapi/             OpenAPI spec (spec.ts) and Scalar setup, mounted at /api-reference
prisma/                schema + reviewed migrations
tests/                 unit and integration suites (Vitest + Supertest)
```
