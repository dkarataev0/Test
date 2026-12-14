import { defineConfig, devices } from "@playwright/test";

/**
 * E2E в демо-режиме. Нужна локальная БД с миграциями и сидом:
 *   DATABASE_URL=... npm run db:migrate && npm run db:seed -- --demo-prices
 * Сервер поднимается автоматически (или укажите E2E_BASE_URL на уже запущенный).
 */
const port = 3200;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  use: { launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}, baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`, ...devices["Pixel 7"], locale: "ru-RU" },
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: `npx next start -p ${port}`,
    port,
    reuseExistingServer: true,
    env: { DEMO_MODE: "true", DATABASE_URL: process.env.DATABASE_URL ?? "" },
  },
});
