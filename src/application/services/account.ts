import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";

/** Whether the account can sign in with a password (accounts created with Google have none until they set one). */
export async function hasPasswordLogin(userId: string): Promise<boolean> {
  const { data } = await getAdminClient().auth.admin.getUserById(userId);
  return (data.user?.identities ?? []).some((i) => i.provider === "email");
}
