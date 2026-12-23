import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

interface VercelJson {
  rewrites: { source: string; destination: string }[];
  headers?: { source: string; headers: { key: string; value: string }[] }[];
  buildCommand?: string;
}

const tmp = mkdtempSync(join(tmpdir(), 'flagt-bundle-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('vercel function entry', () => {
  it('SPA rewrite excludes /api', () => {
    const cfg = JSON.parse(readFileSync('vercel.json', 'utf8')) as VercelJson;
    const spa = cfg.rewrites.find((r) => r.destination === '/index.html');
    expect(spa).toBeDefined();
    const re = new RegExp(`^${spa!.source}$`);
    for (const p of ['/v/abc', '/g/abc', '/']) expect(re.test(p)).toBe(true);
    for (const p of ['/api/me', '/api/matches/1']) expect(re.test(p)).toBe(false);
  });

  it('X-Robots-Tag noindex on /v/* and /g/*, not elsewhere', () => {
    const cfg = JSON.parse(readFileSync('vercel.json', 'utf8')) as VercelJson;
    // Vercel path patterns: `(.*)` is a regex group; anchored like the rewrite above
    const noindex = (path: string): boolean =>
      (cfg.headers ?? []).some(
        (h) =>
          new RegExp(`^${h.source}$`).test(path) &&
          h.headers.some((x) => x.key.toLowerCase() === 'x-robots-tag' && x.value === 'noindex'),
      );
    for (const p of ['/v/abc', '/v/a/b', '/g/abc']) expect(noindex(p)).toBe(true);
    for (const p of ['/', '/api/me', '/t/1']) expect(noindex(p)).toBe(false);
  });

  it('the function entry exports every method the API uses', () => {
    const entry = readFileSync('api/index.ts', 'utf8');
    for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
      expect(entry).toContain(`export const ${m} = run;`);
  });

  it('every /api path, however deep, reaches the one function (Vercel has no [...path] catch-all)', () => {
    // Outside Next.js a `[...path]` file only matches one segment, so one entry plus a rewrite serves /api/*.
    expect(existsSync('api/index.ts')).toBe(true);
    expect(existsSync('api/[...path].ts')).toBe(false);
    const cfg = JSON.parse(readFileSync('vercel.json', 'utf8')) as VercelJson;
    const first = (path: string) => cfg.rewrites.find((r) => new RegExp(`^${r.source}$`).test(path));
    for (const p of ['/api/me', '/api/auth/callback/google', '/api/tournaments/1/setup'])
      expect(first(p)?.destination).toBe('/api');
    expect(first('/v/abc')?.destination).toBe('/index.html');
  });

  it('a production deploy migrates Neon after the build; previews and local builds never do', async () => {
    // Preview builds share the production database, so they never migrate it.
    const cfg = JSON.parse(readFileSync('vercel.json', 'utf8')) as VercelJson;
    expect(cfg.buildCommand).toBe('node scripts/vercel-build.mjs');
    const { buildSteps } = (await import(pathToFileURL('scripts/vercel-build.mjs').href)) as {
      buildSteps: (env: Record<string, string | undefined>) => string[][];
    };
    expect(buildSteps({ VERCEL_ENV: 'production' })).toEqual([
      ['pnpm', 'build'],
      ['pnpm', 'db:migrate'],
    ]);
    for (const env of [{ VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'development' }, {}])
      expect(buildSteps(env)).toEqual([['pnpm', 'build']]);
  });

  it('package.json requires Node >= 22 (the Neon pool uses the global WebSocket)', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { engines?: { node?: string } };
    expect(pkg.engines?.node).toBe('>=22');
  });

  // Built once for both bundle tests (esbuild takes a few seconds).
  let bundle: string | undefined;
  function buildBundle(): string {
    if (bundle) return bundle;
    const outfile = join(tmp, 'app.mjs');
    execFileSync(process.execPath, ['scripts/build-server.mjs', '--outfile', outfile], {
      stdio: 'pipe',
    });
    bundle = outfile;
    return outfile;
  }

  it(
    'bundle answers GET /api/me with 401 over a (dummy) Neon DATABASE_URL',
    { timeout: 60_000 },
    async () => {
      const outfile = buildBundle();
      const saved = { url: process.env.DATABASE_URL, pglite: process.env.FLAGT_PGLITE };
      // never connected: /api/me without a session cookie answers before any query
      process.env.DATABASE_URL = 'postgres://user:pass@db.invalid/flagt';
      delete process.env.FLAGT_PGLITE;
      try {
        const mod = (await import(/* @vite-ignore */ pathToFileURL(outfile).href)) as {
          fetchHandler: (req: Request) => Promise<Response>;
        };
        const res = await mod.fetchHandler(new Request('http://localhost/api/me'));
        expect(res.status).toBe(401);
      } finally {
        if (saved.url === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = saved.url;
        if (saved.pglite !== undefined) process.env.FLAGT_PGLITE = saved.pglite;
      }
    },
  );

  it('the deployed function has no test sign-in, whatever the env says', { timeout: 60_000 }, async () => {
    const saved = { ...process.env };
    process.env.DATABASE_URL = 'postgres://user:pass@db.invalid/flagt';
    process.env.NODE_ENV = 'test';
    process.env.FLAGT_TEST_AUTH = '1';
    delete process.env.VERCEL_ENV;
    try {
      const mod = (await import(/* @vite-ignore */ `${pathToFileURL(buildBundle()).href}?gate`)) as {
        fetchHandler: (req: Request) => Promise<Response>;
      };
      const res = await mod.fetchHandler(
        new Request('http://localhost/api/test/sign-in', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: 'u1', name: 'A', email: 'a@b.test' }),
        }),
      );
      expect(res.status).toBe(404);
    } finally {
      process.env = saved;
    }
  });

  it('the function bundle never contains PGlite (dev/test only)', { timeout: 60_000 }, () => {
    const text = readFileSync(buildBundle(), 'utf8');
    for (const needle of ['@electric-sql/pglite', 'drizzle-orm/pglite', 'FLAGT_PGLITE'])
      expect(text.includes(needle), `bundle contains ${needle}`).toBe(false);
  });
});
