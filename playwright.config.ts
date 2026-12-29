import { defineConfig, devices } from "@playwright/test";

import { getTestDatabaseUrl } from "./tests/e2e/test-db-safety";

const databaseUrl = getTestDatabaseUrl();
const baseURL = "http://localhost:3100";
const authSecret = "squadfinder-playwright-local-test-secret";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: "list",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev -- --port 3100",
    url: `${baseURL}/login`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      AUTH_SECRET: authSecret,
      AUTH_URL: baseURL,
      DATABASE_URL: databaseUrl,
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
  },
});
