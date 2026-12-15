# Rotaflow Backend

A Node.js REST API for employer account management, employee and role management, and four-week workforce schedule generation.

The scheduler assigns each employee to work or rest across weeks 1–4. The API replaces the employer's existing schedule and assigns a random rest week per employee, with `restPerWeek` used to limit how many employees can share a rest week.

## Features

- Employer registration and login with bcrypt password hashing and JWT responses
- Employer CRUD operations
- Employee CRUD operations scoped to an employer
- Employer-specific workforce role CRUD operations
- Four-week work/rest schedule generation
- Employee and role information included in generated schedule responses
- OpenAPI documentation rendered with Scalar
- Docker and Docker Compose support

## Tech stack

- Node.js 22
- Express 5
- PostgreSQL via Prisma 6
- bcryptjs and JSON Web Tokens
- Scalar API reference (`@scalar/express-api-reference`)
- Docker and Docker Compose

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

## API routes

All application routes are mounted below `/api`.

| Resource | Routes |
| --- | --- |
| Employers | `POST /api/employers/register`, `POST /api/employers/login`, `GET /api/employers`, `GET /api/employers/:id`, `PUT /api/employers/:id`, `DELETE /api/employers/:id` |
| Employees | `POST`, `GET`, `PUT`, and `DELETE` under `/api/employers/:employerId/employees` |
| Roles | `POST`, `GET`, `PUT`, and `DELETE` under `/api/employers/:employerId/roles` |
| Schedules | `POST /api/employers/:employerId/schedule` |

## Documentation

API documentation is rendered with [Scalar](https://scalar.com/) from the OpenAPI document the server itself serves — there is no separately hosted or generated copy to drift out of sync.

- **Interactive reference:** `http://localhost:5000/api-reference` — browsable API reference with a built-in client for trying requests. (Scalar loads its frontend bundle from the jsDelivr CDN, so the browser needs internet access to render it.)
- **Raw OpenAPI document:** `http://localhost:5000/openapi.json` — use this for client/codegen tooling (OpenAPI 3.1.0).
- **Legacy URL:** `/api-docs` (the former Swagger UI path) returns a `301` redirect to `/api-reference`.

The spec's source of truth is `src/openapi/spec.ts`, a hand-maintained TypeScript object transcribed from the routes, controllers, and Prisma schema; `src/openapi/setupDocs.ts` mounts it. Update it in the same change whenever endpoints, payloads, or status codes change — `tests/unit/docs.test.ts` guards against drift by asserting the documented paths match the mounted routes and that every `$ref` resolves.

One deliberate omission: the spec declares no authentication scheme. Register and login issue JWTs, but no route currently verifies a token, so documenting a `bearerAuth` requirement would describe behaviour the API does not have.

## Environment variables

Copy `.env.example` to `.env` in the repository root and fill in real values. The app validates its configuration at startup (`src/config/env.ts`) and fails fast on missing or invalid values — there are no defaults for secrets.

Application variables:

- `NODE_ENV` — optional, one of `development` (default), `test`, `production`.
- `PORT` — optional, defaults to `5000`.
- `DATABASE_URL` — **required.** PostgreSQL connection string used by Prisma.
- `JWT_SECRET` — **required,** minimum 8 characters. Signs the JWTs issued on register/login. Use a long random value in production (e.g. `openssl rand -hex 32`).
- `CORS_ORIGINS` — optional, comma-separated allowed browser origins. Defaults to `http://localhost:5173,https://rotaflow-frontend.vercel.app`.

Docker Compose only (see `docker-compose.yaml`):

- `POSTGRES_USER` — optional, defaults to `postgres`.
- `POSTGRES_PASSWORD` — **required** by Compose; it fails fast without it.
- `POSTGRES_DB` — optional, defaults to `rotaflow`.

Tests only:

- `TEST_DATABASE_URL` — connection string for the disposable integration-test database. The integration suite is skipped while this is unset.

## Local setup

### Node.js

Node.js 22 is required (see `engines` in `package.json`). You also need a reachable PostgreSQL database — either your own or the one from Docker Compose below.

```bash
git clone https://github.com/muthomi101/rotaflow-backend.git
cd rotaflow-backend
cp .env.example .env   # then fill in real values
npm install            # the postinstall script runs `prisma generate`
npm run db:deploy      # apply prisma/migrations to DATABASE_URL
npm run dev            # tsx watch src/server.ts, with automatic restarts
```

For a production-style run instead of the dev watcher:

```bash
npm run build
npm start              # node dist/server.js
```

On startup the server connects to the database with bounded retries and only then begins listening — it does not create or alter schema automatically, so run the migrations above first. Smoke checks:

```text
GET http://localhost:5000/                 -> "Rotaflow backend is running."
GET http://localhost:5000/health/live      -> process liveness (does not touch the database)
GET http://localhost:5000/health/ready     -> 200 when the database answers, otherwise 503
```

Database scripts: `npm run db:migrate` (create/apply migrations in development), `npm run db:deploy` (apply migrations for deployment), `npm run db:studio` (Prisma Studio).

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

## Notes and current behavior

- Employer registration and login use National ID plus password credentials. Passwords are bcrypt-hashed and never returned by the API.
- Registration and login issue JWTs (1-day and 8-hour expiry respectively), but no route currently verifies a token or enforces authentication — see "Documentation" above for how the spec reflects this.
- Request bodies are not schema-validated, apart from manual missing-field checks on employer register/login. Omitting a field the database requires on other endpoints surfaces as a `500` from the controller.
- CORS allows the origins configured in `CORS_ORIGINS` (by default `http://localhost:5173` and `https://rotaflow-frontend.vercel.app`) and allows credentials.
- The server never alters the schema at startup. Apply `prisma/migrations` explicitly with `npm run db:deploy` (or `db:migrate` in development) before first use.
- `setup.sh` is a leftover scaffolding script from the project's earliest iteration (it generates a plain-JavaScript Express app). It is not used by the current build, test, or Docker flows and is kept only for historical reference.
