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
- PostgreSQL
- Sequelize 6
- bcrypt and JSON Web Tokens
- Scalar API reference (`@scalar/express-api-reference`)
- Docker and Docker Compose

## Project structure

```text
src/
  server.js          Application entry point and middleware setup
  config/            PostgreSQL/Sequelize configuration
  controllers/       HTTP request and database operations
  models/            Sequelize Employer, Employee, Role, and Schedule models
  routes/            Employer, employee, role, and schedule routes
  openapi/           OpenAPI spec and Scalar setup
migrations/          Database migration files
Dockerfile           Node 22 container image
docker-compose.yaml  Docker Compose development service
package.json         npm scripts and dependencies
setup.sh             Initial project scaffolding script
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

Create a `.env` file in the repository root:

```dotenv
PORT=5000
DATABASE_URL=postgres://username:password@host:5432/rotaflow
JWT_SECRET=your-secret-key
```

- `PORT` is optional and defaults to `5000`.
- `DATABASE_URL` is required by the Sequelize connection.
- `JWT_SECRET` is optional in the current implementation but should be set in every deployed environment. When unset, the employer controller uses `supersecretkey`.

The database configuration currently enables SSL with `rejectUnauthorized: false` for PostgreSQL connections.

## Local setup

### Node.js

Node.js 22 is the version used by the Docker image.

```bash
git clone https://github.com/muthomi101/rotaflow-backend.git
cd rotaflow-backend
npm install
```

Create `.env`, then start the API:

```bash
npm start
```

For automatic restarts during development:

```bash
npm run dev
```

The server starts only after Sequelize connects and runs `sequelize.sync({ alter: true })`. The health/test route is:

```text
GET http://localhost:5000/
```

### Docker Compose

The Compose file starts the backend only; it does not start a PostgreSQL container. Supply a PostgreSQL `DATABASE_URL` in `.env` or add database environment configuration to the service.

```bash
docker compose up --build
```

The backend is published on port `5000` and runs `npm run dev` in the container.

## Schedule generation

Generate a four-week schedule for an employer:

```bash
curl -X POST http://localhost:5000/api/employers/EMPLOYER_ID/schedule \
  -H "Content-Type: application/json" \
  -d '{"restPerWeek": 2}'
```

`restPerWeek` controls the attempted rest-week distribution. Each employee receives an entry for all four weeks, with one randomly selected week marked `rest` and the remaining weeks marked `work`. Existing schedules for the employer are deleted before the new entries are created.

## Testing

```bash
npm test
npm run test:unit
npm run test:e2e
npm run test:coverage
```

The unit suite mocks database and controller dependencies. The E2E suite starts the Express app with Supertest and mocks the data layer where no test database is configured.

## Notes and current behavior

- Employer registration and login use National ID plus password credentials.
- JWT generation exists, but the current route handlers do not appear to enforce authentication middleware globally or on individual routes.
- CORS allows `http://localhost:5173` and `https://rotaflow-frontend.vercel.app`.
- `sequelize.sync({ alter: true })` updates database models automatically at startup; migrations are also stored in `migrations/`.
