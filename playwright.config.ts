import { randomUUID } from 'node:crypto';
import { defineConfig } from '@playwright/test';

const port = 3100;

// An admin account for the tests, new and random each run, so no known password is ever in a database.
// The test workers get these settings from the main process.
process.env.TEST_ADMIN_EMAIL ??= `${randomUUID()}@example.com`;
process.env.TEST_ADMIN_PASSWORD ??= randomUUID();

// Opens the real app in a browser. Needs a migrated database and `npm run build` first.
export default defineConfig({
  testDir: 'tests/screens',
  fullyParallel: true,
  use: {
    baseURL: `http://localhost:${port}`,
    // The smallest phone we support.
    viewport: { width: 360, height: 640 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm start',
    env: {
      PORT: String(port),
      ADMIN_EMAIL: process.env.TEST_ADMIN_EMAIL,
      ADMIN_PASSWORD: process.env.TEST_ADMIN_PASSWORD,
    },
    url: `http://localhost:${port}/api/health`,
  },
});
