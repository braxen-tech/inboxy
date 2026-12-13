/* eslint-disable react-hooks/rules-of-hooks -- Playwright fixtures: `use` is not a React hook */
import { test as base } from "@playwright/test";
import { loadE2eEnv, type E2eEnv } from "../config/env";
import { cleanupRun, type CleanupReport } from "../support/cleanup";
import { createE2eAdmin, supabaseCleanupDb } from "../support/admin-client";
import { createRunId, e2eEmail } from "../support/run-id";
import { LoginPage } from "../pages/login-page";
import { OnboardingPage } from "../pages/onboarding-page";

export interface TestAccount {
  id: string;
  email: string;
  password: string;
}

interface Fixtures {
  env: E2eEnv;
  runId: string;
  /** Creates confirmed accounts (no inbox needed). Everything is deleted after the test, pass or fail. */
  createAccount: (role: string) => Promise<TestAccount>;
  loginPage: LoginPage;
  onboardingPage: OnboardingPage;
}

export const test = base.extend<Fixtures>({
  env: async ({}, use) => use(loadE2eEnv()),
  runId: async ({}, use) => use(createRunId()),

  createAccount: async ({ env, runId }, use) => {
    const admin = createE2eAdmin(env.supabaseUrl, env.serviceKey);
    await use(async (role) => {
      const email = e2eEmail(runId, role);
      const password = `Pw-${runId}-Aa1!`;
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw new Error(`Could not create test account: ${error?.message}`);
      return { id: data.user.id, email, password };
    });
    // Runs even when the test failed.
    const report: CleanupReport = await cleanupRun(supabaseCleanupDb(admin), runId);
    if (report.errors.length) throw new Error(`E2E cleanup failed: ${report.errors.join("; ")}`);
  },

  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  onboardingPage: async ({ page }, use) => use(new OnboardingPage(page)),
});

export { expect } from "@playwright/test";
