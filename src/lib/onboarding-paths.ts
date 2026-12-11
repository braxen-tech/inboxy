/** First screen after picking a plan: AI setup when the plan serves customers on channels, else the store. */
export function welcomePathAfterCheckout(orgSlug: string, features: readonly string[] | null | undefined): string {
  return features?.includes("whatsapp")
    ? `/${orgSlug}/getting-started?welcome=1`
    : `/${orgSlug}/store?welcome=1`;
}
