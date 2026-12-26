import { defineConfig } from '@playwright/test';

const port = 3100;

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
    env: { PORT: String(port) },
    url: `http://localhost:${port}/api/health`,
  },
});
