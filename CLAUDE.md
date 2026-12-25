# Flag Tournament

Mobile-first web app that runs a 4-team 5v5 flag football tournament: setup, sideline scoring, standings,
player ranking, view-only page. Spec and plan: `docs/superpowers/`. Deploy guide: `docs/deploy.md`.
Real-phone checklist: `docs/rehearsal.md`.

## Commands

| Command | Does |
| --- | --- |
| `pnpm dev` | Dev server, also serves `/api/*` (PGlite at `.data/pg` unless `DATABASE_URL` is set) |
| `pnpm build` | Typecheck, app build, API bundle `api/_bundle/app.mjs` |
| `pnpm typecheck && pnpm lint && pnpm test` | Must be green before every commit |
| `pnpm format` | Prettier write |
| `pnpm test:e2e` | Playwright, Chromium and WebKit, port 4273 (builds and starts its own server) |
| `pnpm db:generate` | New migration from `server/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL` |

Never run `pnpm build` and `pnpm test:e2e` at the same time: both write `dist/`.

## Layout

| Path | Holds |
| --- | --- |
| `src/domain/` | Tournament rules: schedule, plays, clock, standings, bracket, stats |
| `src/api/` | Route table, zod schemas, client |
| `src/score/` | Scorer's device store (Dexie) and sync |
| `src/features/` | Screens: `organizer/` (`/`, `/t/:id`, `/m/:id`), `setup/`, `score/` (`/g/:token`), `viewer/` (`/v/:slug`), `shared/` |
| `src/app/`, `src/ui/`, `src/lib/` | Router and service worker, controls, browser helpers |
| `server/` | `http/` app and Vercel entry, `tournaments/`, `score/`, `auth/`, `db/` (Drizzle, migrations), `dev/` local API |
| `api/index.ts` | The one Vercel function; loads the bundle built by `scripts/build-server.mjs` |

## Server and deploy

- Local API runs inside Vite (`server/dev/`). `DATABASE_URL` unset means PGlite; `FLAGT_PGLITE=memory` forces it in memory.
- Test sign-in needs `FLAGT_TEST_AUTH=1` outside production and preview; the Vercel entry forces it off.
- A production deploy builds then migrates (`scripts/vercel-build.mjs`); preview never migrates.
- Organizer routes check ownership. The match link token is the scorer's credential: never log it in app code.

## Tests

- Unit and component tests sit in `__tests__/` next to the code (Vitest; server tests use PGlite).
- `e2e/`: full tournament, offline reload, device takeover, screen sizes.

## Architecture rules

- `src/domain/` is pure TypeScript: no React, Dexie, DOM, `src/score/`, `src/features/` or `server/`
  (ESLint enforces it). All tournament rules live there; plays are the only source of truth.
- `src/api/` is the contract shared by client and server. Add a key to `API` only together with its handler
  (`createApp` throws otherwise). New route modules are imported in `server/http/routeModules.ts`.
- A tournament is active, archived or deleted (`archived_at`, `deleted_at`); rows are never removed. Organizer
  writes to a non-active one answer 409 `read-only`. A deleted one answers 404 on the view link and 410 `gone`
  to scorers, whose devices must keep every unsent play until it is restored.
- `server/` never imports React or Dexie. The Vercel bundle never imports PGlite.
- All UI strings are in `src/i18n/vi.ts` (a pure module).

## Constraints

- UI text is Vietnamese; football terms stay English (TD, flag pull, sack, interception, extra point,
  safety, timeout). Code, comments and commits are English.
- Every screen works at 360 x 640 with no horizontal scroll. Buttons used while recording are at least 46 px.
- The scoring screen is always light.
- Exactly 4 teams, 5 to 15 players each, each with a jersey number (unique within the team), a name or both.
- The view-only page never contains emails, scorer links or shared player ids.
- Own app and database; no connection to Flagbook data.
