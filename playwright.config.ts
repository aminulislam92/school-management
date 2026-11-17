// Browser tests (T7.1, T7.2): `npm run e2e`. Two journeys through the real app in Chromium, on
// the school "e2e" that e2e/setup.ts makes before them (http://e2e.localhost:3000 — every
// browser sends *.localhost to this computer). One at a time, in order: the second journey
// meets the student the first one admitted.
//   your computer  start `npm run dev` first (its server is reused), or let Playwright start it;
//                  on Windows, if dev throws EPERM in .next, use `npm run build` + `npm run start`
//   CI             the built app (`npm run build`, then `npm run start`)
import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  timeout: 180_000, // `npm run dev` compiles each page the first time it is opened
  expect: { timeout: 20_000 },
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://e2e.localhost:3000",
    locale: "bn-BD",
    timezoneId: "Asia/Dhaka",
    actionTimeout: 30_000,
    navigationTimeout: 90_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: CI ? "npm run start" : "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !CI,
    timeout: 180_000,
  },
});
