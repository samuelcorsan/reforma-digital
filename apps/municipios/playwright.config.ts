import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:4331';
export default defineConfig({
  testDir: './tests',
  use: { baseURL },
  webServer: { command: 'astro preview --host 127.0.0.1 --port 4331 --ignore-lock', url: baseURL },
});
