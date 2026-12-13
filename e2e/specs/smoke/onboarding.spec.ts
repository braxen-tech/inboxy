import { test, expect } from "../../fixtures";

test("new account signs in and completes the company step up to the plan choice", async ({
  page, createAccount, loginPage, onboardingPage, runId,
}) => {
  const account = await createAccount("owner");
  await loginPage.open();
  await loginPage.signIn(account.email, account.password);

  await page.waitForURL(/\/onboarding/);
  await onboardingPage.expectCompanyStep();

  const company = `${runId} Clínica`;
  await onboardingPage.fillCompany({ name: company, segmentLabel: "Clínica ou consultório", whatsapp: "11999990000" });
  await onboardingPage.expectPlanStep(company);
  await expect(page).toHaveURL(/step=plan/);
});
