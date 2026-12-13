import { defineConfig } from "@playwright/test";
import { loadE2eEnv } from "./e2e/config/env";

const { baseURL } = loadE2eEnv();

export default defineConfig({
  testDir: "./e2e/specs",
  outputDir: "./e2e/.output",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e/.report" }]],
  globalTeardown: "./e2e/global-teardown.ts",
  use: { baseURL, locale: "pt-BR", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "smoke", testMatch: /smoke\/.*\.spec\.ts/ },
    { name: "full", testMatch: /(smoke|full)\/.*\.spec\.ts/ },
  ],
});
