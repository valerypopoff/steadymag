import { defineConfig, devices } from "@playwright/test";

// Keep an unconfigured browser-proof run away from the ordinary local stack.
// `compose.e2e.yaml` owns this dedicated, disposable port.
const baseURL = process.env.STEADYMAG_E2E_BASE_URL ?? "http://studio.localhost:8081";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 30_000,
  retries: process.env.CI ? 2 : 0,
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      scale: "css"
    }
  },
  use: {
    colorScheme: "light",
    deviceScaleFactor: 1,
    baseURL,
    trace: "on-first-retry"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]
});
