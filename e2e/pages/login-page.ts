import type { Page } from "@playwright/test";

export class LoginPage {
  constructor(private readonly page: Page) {}

  async open(mode: "login" | "signup" = "login") {
    await this.page.goto(mode === "signup" ? "/login?mode=signup" : "/login");
  }

  async submit(email: string, password: string, action: "Entrar" | "Criar conta") {
    await this.page.getByLabel("Email").fill(email);
    await this.page.getByLabel("Senha", { exact: false }).first().fill(password);
    await this.page.getByRole("button", { name: action, exact: true }).click();
  }

  signIn(email: string, password: string) {
    return this.submit(email, password, "Entrar");
  }

  signUp(email: string, password: string) {
    return this.submit(email, password, "Criar conta");
  }
}
