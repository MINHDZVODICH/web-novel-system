import { defineConfig } from '@playwright/test';
import path from 'node:path';

const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL environment variable is required');
}

const nextDevEngine =
  process.env.NEXT_DEV_ENGINE === 'turbopack' ? '--turbopack' : '--webpack';
const nextDevCommand = `npx next dev ${nextDevEngine} --hostname 127.0.0.1 --port 54602`;

export default defineConfig({
  testDir: './tests',
  testMatch: process.env.PLAYWRIGHT_TEST_MATCH || 'wire-author-browser.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:54602',
    headless: true,
    channel: 'chrome',
  },
  webServer: [
    {
      command: 'npx tsx test-server.ts',
      cwd: path.resolve(__dirname, '../backend/test'),
      url: 'http://127.0.0.1:54601/health/live',
      env: {
        TEST_DATABASE_URL: testDbUrl,
      },
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 30000,
    },
    {
      command: nextDevCommand,
      cwd: path.resolve(__dirname, './'),
      url: 'http://127.0.0.1:54602/login',
      env: {
        API_INTERNAL_BASE_URL: 'http://127.0.0.1:54601',
      },
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 60000,
    },
  ],
});
