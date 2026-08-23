import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.STEADYMAG_E2E_BASE_URL ?? "http://studio.localhost";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL,
    trace: "on-first-retry"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]
});
