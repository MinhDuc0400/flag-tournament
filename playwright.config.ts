import { defineConfig, devices } from '@playwright/test';

// Own port, and never reuse a running server: the tests must not run against another app.
const PORT = 4273;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 5'], viewport: { width: 360, height: 640 } } },
    { name: 'webkit', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    // `vite preview` defaults NODE_ENV to production, which (correctly) turns test sign-in off. Only the
    // preview step runs as `test`; the build stays a production build.
    command: `pnpm build && NODE_ENV=test pnpm preview --port ${PORT} --strictPort`,
    // Local API (server/dev/vitePlugin.ts): test sign-in, fresh in-memory PGlite per server start.
    env: { FLAGT_TEST_AUTH: '1', FLAGT_PGLITE: 'memory' },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
