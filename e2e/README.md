# Customer Management browser acceptance

Prerequisites: Docker with Compose, installed Chrome or Edge, and Node dependencies for both projects.

1. Copy `../aslikaata_be/.env.e2e.example` to `../aslikaata_be/.env.e2e` without changing the local `*_e2e` database restriction.
2. From `aslikaata_be`, run `npm run e2e:infra:up`.
3. From `aslikaata_admin_fe`, run `npm run test:e2e`.
4. Inspect `playwright-report/index.html` or run `npm run test:e2e:report`.
5. From `aslikaata_be`, run `npm run e2e:infra:down` to remove the disposable database.

The test command seeds deterministic fixtures only after the safety script verifies `NODE_ENV=test`, explicit isolation confirmation, a local replica-set URI, a matching `*_e2e` database name, mock messaging, disabled demo seeding and disabled dispatch mutations. The backend repeats the same checks at startup. The Playwright global setup also requires the backend health endpoint to report the isolated `aslikaata_e2e` database before authentication or mutations run.

Use `npm run test:e2e:read-only` only after starting and seeding the isolated backend separately. Both desktop and mobile projects use the installed Chrome channel by default; set `PLAYWRIGHT_CHANNEL=msedge` to use Edge.
