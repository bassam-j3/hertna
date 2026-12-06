import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = process.env.HARETNA_WEB_PORT ?? '5173';
const baseURL = process.env.HARETNA_WEB_URL ?? `http://127.0.0.1:${port}`;
const artifactRoot = process.env.HARETNA_ARTIFACT_DIR
  ? path.join(process.env.HARETNA_ARTIFACT_DIR, 'playwright')
  : path.join(here, 'test-results');

export default defineConfig({
  testDir: './tests/pilot',
  outputDir: path.join(artifactRoot, 'results'),
  timeout: 45_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: path.join(artifactRoot, 'results.json') }],
    ['html', { outputFolder: path.join(artifactRoot, 'report'), open: 'never' }],
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'ar-SY',
    timezoneId: 'Asia/Damascus',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `node ${path.join(
      here,
      'node_modules',
      'vite',
      'bin',
      'vite.js',
    )} --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      // Keep browser traffic same-origin so the real HttpOnly cookies and the
      // backend CSRF origin guard are exercised through the Vite proxy.
      VITE_API_URL: '',
      HARETNA_API_URL: process.env.HARETNA_API_URL ?? '',
    },
  },
});
