# Flag Tournament

Web app chạy giải flag football 5v5 nội bộ 4 đội.

```bash
pnpm install   # Node 22, pnpm 9
pnpm dev       # http://localhost:5173, API included
pnpm typecheck && pnpm lint && pnpm test
pnpm build
```

No setup is needed locally: the API uses PGlite in `.data/pg`. Environment variables for a real database and
Google sign-in are listed in `.env.example`. See `CLAUDE.md` for architecture rules.
