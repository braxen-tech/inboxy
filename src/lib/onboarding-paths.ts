/** First screen after the plan is paid: "Primeiros passos" for customer service, the store editor for creators. */
export function welcomePathAfterCheckout(orgSlug: string, modules: readonly string[] | null | undefined): string {
  return modules?.includes("atendimento")
    ? `/${orgSlug}/getting-started?welcome=1`
    : `/${orgSlug}/store/profile?welcome=1`;
}
