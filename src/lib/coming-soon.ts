/**
 * Integrations shown as "Em breve": the code works, but they stay closed to companies until launch
 * (Meta app review, Google security review). Remove an id here to open it again.
 */
export const COMING_SOON_INTEGRATIONS = new Set<string>(["instagram", "messenger", "gmail"]);

export function isComingSoon(id: string): boolean {
  return COMING_SOON_INTEGRATIONS.has(id);
}

export const COMING_SOON_SUMMARY = "Disponível em breve";
