import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';

/**
 * Browser e2e against the test database. Starts its own API and web on separate ports,
 * so it does not clash with `pnpm dev` (or with the other portfolio projects).
 *
 * - Local: builds API and web first and uses the installed Chrome.
 * - CI: everything is already built; the web with API_PROXY_TARGET pointing at the test API
 *   (Next rewrites are fixed at build time).
 */

// Local: take only the test database URL from apps/api/.env.
if (!process.env.CI && existsSync('../api/.env')) {
  const local = parseEnv(readFileSync('../api/.env', 'utf8'));
  process.env.DATABASE_URL_TEST ??= local.DATABASE_URL_TEST;
}

const API_PORT = Number(process.env.E2E_API_PORT ?? 4101);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3101);
const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const TEST_DB = process.env.DATABASE_URL_TEST;
const CI = Boolean(process.env.CI);
const OSRM_URL = 'http://127.0.0.1:4798';
if (!TEST_DB?.match(/_test(\?|$)/)) {
  throw new Error('DATABASE_URL_TEST must point to a *_test database.');
}

export const E2E = { API_URL, WEB_URL, TEST_DB };

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: WEB_URL,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Local: the system Chrome (no browser download). CI: Playwright's Chromium.
        ...(CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
  webServer: [
    {
      // Fake OSRM: "Trazar por rutas" never calls the public server from the tests.
      command: 'node e2e/fake-osrm.mjs',
      url: `${OSRM_URL}/health`,
      reuseExistingServer: false,
    },
    {
      command: CI ? 'node dist/main.js' : 'pnpm run build && node dist/main.js',
      cwd: '../api',
      url: `${API_URL}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        // No rate limiting or logs (see AppModule).
        NODE_ENV: 'test',
        PORT: String(API_PORT),
        DATABASE_URL: TEST_DB,
        CORS_ORIGIN: WEB_URL,
        PUBLIC_WEB_URL: WEB_URL,
        SWAGGER_ENABLED: 'false',
        OSRM_URL,
        // Read from the database: tests check changes right after making them.
        REDIS_URL: '',
      },
    },
    {
      command: [
        ...(CI ? [] : ['pnpm exec next build']),
        `pnpm exec next start --port ${WEB_PORT}`,
      ].join(' && '),
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 300_000,
      env: { API_PROXY_TARGET: API_URL },
    },
  ],
});
