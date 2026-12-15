# Rotaflow Backend — project notes

Stack: Node 22 + TypeScript (strict), Express 5, Prisma 7 + PostgreSQL 16,
Zod 4, Vitest + Supertest, Docker, GitHub Actions CI. Default branch: `main`
(verify via `origin/HEAD`).

## Commands

- Install: `npm install` (postinstall runs `prisma generate`)
- Dev: `npm run dev` (tsx watch on `PORT`, default 5000)
- Verify: `npm run typecheck && npm run lint && npm run format:check && npm test`
- Tests: `npm run test:unit` | `npm run test:integration` (needs migrated test
  DB: `DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate deploy` first;
  suites skip when `TEST_DATABASE_URL` unset — CI always sets it)
- DB: `npm run db:deploy` (CI/prod), `npm run db:migrate` (dev authoring), `npm run db:studio`
- Docker prod: `docker compose up -d --build` (db + one-off `migrate` job + backend runtime)
- Docker dev: `docker compose -f docker-compose.yaml -f docker-compose.dev.yaml up`
  (bind mount + tsx watch; add `--profile test` for the disposable test DB)

## Env (fail-fast, no secret defaults)

Required: `DATABASE_URL`, `JWT_SECRET`, `POSTGRES_PASSWORD` (compose).
Copy `.env.example` → gitignored `.env`. Parallel worktrees: distinct
`PORT`/`POSTGRES_PORT`/`TEST_DB_PORT` + distinct databases.

## Architecture map

- `src/server.ts` boot/shutdown/retry · `src/app.ts` app factory (tests import it)
- `src/routes` → `src/controllers` → `src/services` (auth, scheduling engine+service)
- `src/middleware`: `requireAuth` (DB-backed; `tokenVersion` revokes tokens),
  `requireRole`, `organizationScope`, `validate` (Zod), central `errorHandler` (`HttpError`)
- Health: `/health/live`, `/health/ready` (DB SELECT 1), `/health` alias

## Repo conventions (delta)

- Every query org-scoped (token org must match path org); cross-tenant = 403
- Lists: offset pagination, envelope `{data,total,page,limit}` (default 1/25, max limit 200)
- Controllers throw `HttpError`; Zod strict schemas on all bodies + UUID params
- Migrations: reviewed SQL; hand-adjust when data must be preserved/discarded (document in PR)
- Integration suites share one DB + TRUNCATE in beforeEach → `fileParallelism: false`
- Schedule generation is deterministic (pure engine in `src/services/schedulingEngine.ts`)
- Prisma 7: pg driver adapter (`@prisma/adapter-pg`), generated client in
  `src/generated/prisma` (generated, gitignored — never hand-edit); CI audit
  gate is `high` (see comment in `.github/workflows/ci.yml`)
