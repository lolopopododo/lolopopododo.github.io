import { defineConfig } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
// Codes d'essai du serveur de partage, créés une fois et jamais publiés.
if (!existsSync('serveur/.dev.vars')) writeFileSync('serveur/.dev.vars', execFileSync('node', ['serveur/cles.mjs', 'essai']));
const port = +process.env.PORT || 4173;
const mobile = { isMobile: true, hasTouch: true };
export default defineConfig({
  testDir: 'tests',
  timeout: 30000,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, locale: 'fr-FR', timezoneId: 'Europe/Paris' },
  webServer: [
    { command: 'node tests/serveur.mjs', url: `http://localhost:${port}`, reuseExistingServer: true },
    { command: 'npx wrangler dev --port 8787 --var MAX_CARNETS:100000 --var MAX_ESSAIS:100000', cwd: 'serveur', port: 8787, reuseExistingServer: true, timeout: 60000 },
  ],
  projects: [
    { name: 'android-360', use: { ...mobile, channel: 'msedge', viewport: { width: 360, height: 740 } } },
    { name: 'android-390', use: { ...mobile, channel: 'msedge', viewport: { width: 390, height: 844 } } },
    { name: 'iphone-390', use: { ...mobile, browserName: 'webkit', viewport: { width: 390, height: 844 } } },
  ],
});
