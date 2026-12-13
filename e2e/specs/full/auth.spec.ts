import { test, expect } from "../../fixtures";

test("wrong password shows an error and stays on /login", async ({ page, createAccount, loginPage }) => {
  const account = await createAccount("owner");
  await loginPage.open();
  await loginPage.signIn(account.email, `${account.password}x`);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("signed-out visitor is sent to /login from a protected page", async ({ page }) => {
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/login/);
});
