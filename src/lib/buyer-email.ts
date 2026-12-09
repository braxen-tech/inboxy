/** Buyer e-mails are stored and compared lowercased: Stripe keeps what the buyer typed, Supabase Auth lowercases. */
export function normalizeBuyerEmail(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  return value ? value : null;
}
