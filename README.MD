# Rotaflow Backend

A REST API that generates four-week work rotas for shift-based teams: every employee gets exactly one rest week per four-week cycle, spread across the team rather than clumped together by hand.

## The problem

Anyone who has built a staff rota in a spreadsheet knows the failure modes. For a team of *n* people over four weeks you are maintaining an *n* × 4 grid by hand, tracking who has rested and who hasn't, and re-checking that the same people don't end up with the worst weeks every cycle. In practice:

- rest weeks clump — several staff are "resting" the same week while others work four straight weeks;
- a mid-cycle change (someone joins, leaves, or a role is added) means rebuilding the grid in a spreadsheet cell by cell;
- regenerating next cycle's rota means replacing the old one, and a half-finished edit can leave a mix of two cycles in the team's copy of the schedule.

Rotaflow exists to make the common case boring and correct: register a team once (employees and their roles), then ask the API for a four-week schedule. Generation is atomic — the new schedule replaces the old one in a single transaction or not at all — and a soft cap on how many employees may share a rest week (`restPerWeek`) spreads rest across the cycle instead of concentrating it.

## What it does

- **Employer accounts** — registration and login with National ID + password, bcrypt-hashed passwords, JWTs issued on both.
- **Team management** — employees and roles are managed per employer; employees may carry an optional role.
- **Schedule generation** — `POST /api/employers/:employerId/schedule` writes one work/rest entry per employee per week for weeks 1–4, with exactly one randomly assigned rest week per employee (subject to the `restPerWeek` soft cap: up to 10 retries, then the pick stands). Responses include each employee's name and role name.
- **Health probes** — `/health/live` for liveness, `/health/ready` (alias `/health`) for readiness.
- **Living documentation** — Scalar renders the OpenAPI document the server itself serves; see [Documentation](#documentation).

What it deliberately is not (yet): an optimiser. It does not model availability, skills, shift coverage, labour rules, or preferences — rest-week assignment is random within the `restPerWeek` cap. See [Current behaviour and limitations](#current-behaviour-and-limitations).

## Quick start

Prerequisites: Node.js 22 and a PostgreSQL database — or Docker, which provides the database for you.

### With Docker Compose (fastest)

```bash
cp .env.example .env        # then set real JWT_SECRET and POSTGRES_PASSWORD values
docker compose up --build   # PostgreSQL 16 + backend on http://localhost:5000
```

### On your own machine

```bash
cp .env.example .env        # then set real DATABASE_URL and JWT_SECRET values
npm install                 # postinstall runs `prisma generate`
npm run db:deploy           # apply prisma/migrations
npm run dev                 # tsx watch src/server.ts
```

### Try it

```bash
# 1. Register an employer (note the returned `id` and `token`)
curl -X POST http://localhost:5000/api/employers/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Jane Employer","nationalId":"12345678","phoneNumber":"+254700000000","organizationName":"Acme Ltd","departmentName":"Operations","password":"strong-password"}'

# 2. Add an employee, then generate the schedule
curl -X POST http://localhost:5000/api/employers/EMPLOYER_ID/employees \
  -H "Content-Type: application/json" \
  -d '{"name":"Peter Worker","nationalId":"22223333","phoneNumber":"+254700000003"}'

curl -X POST http://localhost:5000/api/employers/EMPLOYER_ID/schedule \
  -H "Content-Type: application/json" \
  -d '{"restPerWeek": 1}'

# 3. Open the interactive docs
open http://localhost:5000/api-reference
```

## Documentation

API documentation is rendered with [Scalar](https://scalar.com/) from the OpenAPI document the server itself serves — there is no separately hosted or generated copy to drift out of sync.

- **Interactive reference:** `http://localhost:5000/api-reference` — browsable API reference with a built-in client for trying requests. (Scalar loads its frontend bundle from the jsDelivr CDN, so the browser needs internet access to render it.)
- **Raw OpenAPI document:** `http://localhost:5000/openapi.json` — use this for client/codegen tooling (OpenAPI 3.1.0).
- **Legacy URL:** `/api-docs` (the former Swagger UI path) returns a `301` redirect to `/api-reference`.

The spec's source of truth is `src/openapi/spec.ts`, a hand-maintained TypeScript object transcribed from the routes, controllers, and Prisma schema; `src/openapi/setupDocs.ts` mounts it. Update it in the same change whenever endpoints, payloads, or status codes change — `tests/unit/docs.test.ts` guards against drift by asserting the documented paths match the mounted routes and that every `$ref` resolves.

One deliberate omission: the spec declares no authentication scheme. Register and login issue JWTs, but no route currently verifies a token, so documenting a `bearerAuth` requirement would describe behaviour the API does not have.

## API overview

All application routes are mounted below `/api`.

| Resource | Routes |
| --- | --- |
| Employers | `POST /api/employers/register`, `POST /api/employers/login`, `GET /api/employers`, `GET /api/employers/:id`, `PUT /api/employers/:id`, `DELETE /api/employers/:id` |
| Employees | `POST`, `GET`, `PUT`, and `DELETE` under `/api/employers/:employerId/employees` |
| Roles | `POST`, `GET`, `PUT`, and `DELETE` under `/api/employers/:employerId/roles` |
| Schedules | `POST /api/employers/:employerId/schedule` |

## Configuration

Copy `.env.example` to `.env` in the repository root and fill in real values. The app validates its configuration at startup (`src/config/env.ts`) and fails fast on missing or invalid values — there are no defaults for secrets.

Application variables:

- `NODE_ENV` — optional, one of `development` (default), `test`, `production`.
- `PORT` — optional, defaults to `5000`.
- `DATABASE_URL` — **required.** PostgreSQL connection string used by Prisma.
- `JWT_SECRET` — **required,** minimum 8 characters. Signs the JWTs issued on register/login. Use a long random value in production (e.g. `openssl rand -hex 32`).
- `CORS_ORIGINS` — optional, comma-separated allowlist of cross-origin browser origins (e.g. your deployed frontend). Unset or empty allows no cross-origin requests; same-origin requests — including the Scalar docs — are always allowed. Set real origins only in `.env` / your hosting environment, never hardcoded in code.

Docker Compose only (see `docker-compose.yaml`):

- `POSTGRES_USER` — optional, defaults to `postgres`.
- `POSTGRES_PASSWORD` — **required** by Compose; it fails fast without it.
- `POSTGRES_DB` — optional, defaults to `rotaflow`.

Tests only:

- `TEST_DATABASE_URL` — connection string for the disposable integration-test database. The integration suite is skipped while this is unset.

## Running it

### Development

```bash
npm run dev               # tsx watch src/server.ts, with automatic restarts
```

On startup the server connects to the database with bounded retries and only then begins listening — it does not create or alter schema automatically, so apply the migrations first (`npm run db:deploy`). Smoke checks:

```text
GET http://localhost:5000/                 -> "Rotaflow backend is running."
GET http://localhost:5000/health/live      -> process liveness (does not touch the database)
GET http://localhost:5000/health/ready     -> 200 when the database answers, otherwise 503
```

Database scripts: `npm run db:migrate` (create/apply migrations in development), `npm run db:deploy` (apply migrations for deployment), `npm run db:studio` (Prisma Studio).

### Production-style run

```bash
npm run build
npm start                 # node dist/server.js
```

The `Dockerfile` is a multi-stage Node 22 image: a build stage that installs everything and compiles TypeScript, and a slim runtime stage with production dependencies only, running as the unprivileged `node` user.

### Docker Compose

With `.env` filled in (Compose requires `POSTGRES_PASSWORD` and `JWT_SECRET` from it — see `.env.example`):

```bash
docker compose up --build
```

This starts PostgreSQL 16 (published on port `5432`, data in the `pgdata` volume) and the backend (published on port `5000`, source bind-mounted with `npm run dev` for local development). The backend waits for the database healthcheck before starting, and Compose builds its `DATABASE_URL` from the `POSTGRES_*` values.

An optional disposable test database is available under the `test` profile:

```bash
docker compose --profile test up -d test-db   # PostgreSQL on localhost:5433 (database rotaflow_test)
```

## Schedule generation

Generate a four-week schedule for an employer:

```bash
curl -X POST http://localhost:5000/api/employers/EMPLOYER_ID/schedule \
  -H "Content-Type: application/json" \
  -d '{"restPerWeek": 2}'
```

`restPerWeek` controls the attempted rest-week distribution (a soft cap: up to 10 retries per employee, then the random pick is accepted anyway; omit it to assign rest weeks purely at random). Each employee receives an entry for all four weeks, with one randomly selected week marked `rest` and the remaining weeks marked `work`. Existing schedules for the employer are replaced with the new entries in a single transaction. Returns `404` when the employer has no employees.

## Testing

```bash
npm test                   # full Vitest run (unit + integration)
npm run test:unit          # no database required
npm run test:integration   # requires TEST_DATABASE_URL (see below)
npm run typecheck
npm run lint
npm run format:check
```

The unit suite exercises the app with Supertest against `createApp()` without requiring a database (health endpoints, CORS and malformed-JSON handling, environment validation, and the Scalar/OpenAPI docs).

The integration suite runs against a real PostgreSQL database and is **skipped unless `TEST_DATABASE_URL` is set**. Point it at the disposable database from Compose, apply the migrations, then run it:

```bash
docker compose --profile test up -d test-db
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/rotaflow_test?schema=public npm run db:deploy
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/rotaflow_test?schema=public npm run test:integration
```

## Project structure

```text
src/
  app.ts             Express app factory (middleware, routes, docs)
  server.ts          Entry point: connect to the database, then listen
  config/            Environment validation (Zod) and Prisma client
  controllers/       Employer, employee, role, and schedule handlers
  middleware/        Central error handler and 404 handler
  openapi/           OpenAPI spec and Scalar setup
  routes/            Employer, employee, role, and schedule routes
  utils/             Route-parameter helper
prisma/
  schema.prisma      Data model (Employer, Employee, Role, Schedule)
  migrations/        Migration history
tests/               Unit (supertest, no database required) and integration (real PostgreSQL) suites
Dockerfile           Node 22 multi-stage image (build + production runtime)
docker-compose.yaml  PostgreSQL, optional test database, and backend services
.env.example         Environment template — copy to .env and fill in real values
package.json         npm scripts and dependencies
```

## Tech stack

- Node.js 22
- Express 5
- PostgreSQL via Prisma 6
- bcryptjs and JSON Web Tokens
- Scalar API reference (`@scalar/express-api-reference`)
- Docker and Docker Compose

## Current behaviour and limitations

- Employer registration and login use National ID plus password credentials. Passwords are bcrypt-hashed and never returned by the API.
- Registration and login issue JWTs (1-day and 8-hour expiry respectively), but no route currently verifies a token or enforces authentication — see "Documentation" above for how the spec reflects this. Treat every endpoint as public until auth middleware lands.
- Request bodies are not schema-validated, apart from manual missing-field checks on employer register/login. Omitting a field the database requires on other endpoints surfaces as a `500` from the controller.
- Schedule generation is random rest-week assignment with a soft cap — there are no availability, skill, coverage, or labour-rule constraints, and `restPerWeek` is best-effort (10 retries, then accepted).
- Cross-origin browser access is governed solely by `CORS_ORIGINS` in the environment (empty = no cross-origin origins allowed), with credentials allowed for allowlisted origins. Same-origin requests are always allowed.
- The server never alters the schema at startup. Apply `prisma/migrations` explicitly with `npm run db:deploy` (or `db:migrate` in development) before first use.
