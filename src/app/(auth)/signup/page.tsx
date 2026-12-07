import { redirect } from "next/navigation";

/** /signup is the address people type: open the signup form on /login, keeping the chosen plan. */
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  redirect(plan ? `/login?plan=${encodeURIComponent(plan)}` : "/login?mode=signup");
}
