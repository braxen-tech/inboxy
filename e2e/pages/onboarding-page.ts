import { expect, type Page } from "@playwright/test";

export class OnboardingPage {
  constructor(private readonly page: Page) {}

  async expectCompanyStep() {
    await expect(this.page.getByRole("heading", { name: "Conte sobre a sua empresa" })).toBeVisible();
  }

  async fillCompany(opts: { name: string; segmentLabel: string; whatsapp: string }) {
    await this.page.getByLabel("Nome da empresa").fill(opts.name);
    await this.page.getByLabel("Segmento").click();
    await this.page.getByRole("option", { name: opts.segmentLabel }).click();
    await this.page.getByLabel("WhatsApp para contato").fill(opts.whatsapp);
    await this.page.getByRole("button", { name: "Continuar" }).click();
  }

  async expectPlanStep(companyName: string) {
    await expect(this.page.getByRole("heading", { name: `Escolha o plano da ${companyName}` })).toBeVisible();
    await expect(this.page.getByText(/Teste grátis por 14 dias|Teste grátis/)).toBeVisible();
  }
}
