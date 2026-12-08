import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { safeNextPath } from "@/lib/safe-next-path";

export async function POST(request: Request) {
  const url = new URL(request.url);

  const cookieStore = await cookies();

  /** 303 so the browser follows with GET; default 307 would POST to /login and return 405 */
  // `next` keeps the person on the page they were on (e.g. an invite link) instead of the login.
  const next = safeNextPath(url.searchParams.get("next")) ?? "/login";
  const response = NextResponse.redirect(new URL(next, url.origin), 303);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll().map((c) => ({ name: c.name, value: c.value }));
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  await supabase.auth.signOut();

  return response;
}
