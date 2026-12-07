import {defineConfig} from '@playwright/test';

// Run with the local web server connected to an isolated database and storage directory.
const baseURL = process.env.MATERIALS_TEST_URL ?? 'http://127.0.0.1:3028';
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(baseURL)) throw new Error('Use a local materials test server');

export default defineConfig({
  testDir: './tests/browser', testMatch: 'materials.spec.ts', workers: 1, timeout: 90_000,
  outputDir: '.next/materials-playwright',
  use: {baseURL, launchOptions: {executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH}},
});
