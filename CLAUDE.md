# Flag Tournament

Mobile-first web app that runs a 4-team 5v5 flag football tournament: setup, sideline scoring, standings,
player ranking, view-only page. Spec and plan: `docs/superpowers/`.

## Commands

| Command | Does |
| --- | --- |
| `pnpm dev` | Dev server, also serves `/api/*` (PGlite at `.data/pg` unless `DATABASE_URL` is set) |
| `pnpm build` | Typecheck, app build, API bundle `api/_bundle/app.mjs` |
| `pnpm typecheck && pnpm lint && pnpm test` | Must be green before every commit |
| `pnpm format` | Prettier write |
| `pnpm test:e2e` | Playwright on port 4273 (starts its own server) |
| `pnpm db:generate` | New migration from `server/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL` |

## Architecture rules

- `src/domain/` is pure TypeScript: no React, Dexie, DOM, `src/score/`, `src/features/` or `server/`
  (ESLint enforces it). All tournament rules live there; plays are the only source of truth.
- `src/api/` is the contract shared by client and server. Add a key to `API` only together with its handler
  (`createApp` throws otherwise). New route modules are imported in `server/http/routeModules.ts`.
- `server/` never imports React or Dexie. The Vercel bundle never imports PGlite.
- All UI strings are in `src/i18n/vi.ts` (a pure module).

## Constraints

- UI text is Vietnamese; football terms stay English (TD, flag pull, sack, interception, extra point,
  safety, timeout). Code, comments and commits are English.
- Every screen works at 360 x 640 with no horizontal scroll. Buttons used while recording are at least 46 px.
- The scoring screen is always light.
- Exactly 4 teams, 5 to 15 players each, jersey number required and unique within a team.
- The view-only page never contains emails, scorer links or shared player ids.
- Own app and database; no connection to Flagbook data.
