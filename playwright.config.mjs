import { defineConfig } from '@playwright/test';
const port = +process.env.PORT || 4173;
const mobile = { isMobile: true, hasTouch: true };
export default defineConfig({
  testDir: 'tests',
  timeout: 30000,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, locale: 'fr-FR', timezoneId: 'Europe/Paris' },
  webServer: { command: 'node tests/serveur.mjs', url: `http://localhost:${port}`, reuseExistingServer: true },
  projects: [
    { name: 'android-360', use: { ...mobile, channel: 'msedge', viewport: { width: 360, height: 740 } } },
    { name: 'android-390', use: { ...mobile, channel: 'msedge', viewport: { width: 390, height: 844 } } },
    { name: 'iphone-390', use: { ...mobile, browserName: 'webkit', viewport: { width: 390, height: 844 } } },
  ],
});
