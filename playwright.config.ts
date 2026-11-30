// E2E testovi: pravi pregledac protiv lokalnog servera sa novom, praznom bazom za svako pokretanje.
//   npm run e2e
import { defineConfig, devices } from '@playwright/test';

const STATE = process.env.E2E_STATE || `.wrangler/e2e-${Date.now()}`;
process.env.E2E_STATE = STATE;

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 1, // lokalni wrangler server ponekad zastane pri ucitavanju modula
  reporter: [['list']],
  use: { baseURL: 'http://localhost:8799', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node e2e/setup-db.mjs && npx wrangler pages dev --port 8799 --persist-to ${STATE} --env-file e2e/e2e.env`,
    env: { E2E_STATE: STATE },
    url: 'http://localhost:8799/prijava',
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
