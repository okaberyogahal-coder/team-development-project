import { defineConfig } from '@playwright/test';
import smoke from './playwright.smoke.config';

// Own an isolated server/database, and exercise the generated WebGL player.
export default defineConfig({
  ...smoke,
  testMatch: ['unity-auth.spec.ts', 'plaza-people.spec.ts'],
  grepInvert: undefined,
  timeout: 180000,
  expect: {timeout: 20_000},
  use: { ...smoke.use, actionTimeout: 10000 },
  webServer: {...smoke.webServer, command: 'node --import tsx server/web.ts --hostname 127.0.0.1 --port 3012'},
});
