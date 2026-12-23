/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from './pwa.config';
import { flagtApi } from './server/dev/vitePlugin';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react(), VitePWA(pwaOptions), flagtApi()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    environment: 'node',
    environmentMatchGlobs: [
      ['src/app/**', 'jsdom'],
      ['src/features/**', 'jsdom'],
      ['src/lib/**', 'jsdom'],
      ['src/score/**', 'jsdom'],
      ['src/ui/**', 'jsdom'],
    ],
    setupFiles: ['src/test/setup.ts'],
  },
});
