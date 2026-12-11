"use client";

import { useState, useTransition } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createBrowserClient } from "@supabase/ssr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { firstError, signupSchema } from "@/lib/form-schemas";
import { authErrorMessage } from "@/lib/auth-errors";

export default function PortalSignupPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug;
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("portal");

  const [name, setName] = useState("");
  // Coming from the purchase e-mail: keep the address the purchase was made with, so it links to the new account.
  const purchaseEmail = searchParams.get("email");
  const [email, setEmail] = useState(purchaseEmail ?? "");
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const invalid = firstError(signupSchema.safeParse({ email, password }));
    if (invalid) {
      setError(invalid);
      return;
    }

    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );

    startTransition(async () => {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role: "end_user",
            org_slug: orgSlug,
            full_name: name,
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(`/portal/${orgSlug}/library`)}`,
        },
      });

      if (signUpError) {
        setError(authErrorMessage(signUpError));
        return;
      }

      if (data.user && data.user.identities?.length === 0) {
        setError(t("alreadyRegistered"));
        return;
      }

      if (data.session) {
        router.push(`/portal/${orgSlug}/library`);
      } else {
        setCheckEmail(true);
      }
    });
  }

  if (checkEmail) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm space-y-4 text-center">
          <h1 className="text-2xl font-bold">{t("confirmEmailTitle")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("confirmEmailBody", { email })}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold">{t("signup")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("signupDescription")}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">{t("name")}</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder={t("namePlaceholder")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">{t("email")}</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder={t("emailPlaceholder")} readOnly={!!purchaseEmail} />
            {purchaseEmail && <p className="text-xs text-muted-foreground">{t("samePurchaseEmail")}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t("password")}</Label>
            <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required placeholder={t("passwordMinLength")} minLength={8} />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? t("pendingSignup") : t("signup")}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {t("hasAccount")}{" "}
          <Link href={`/portal/${orgSlug}/login${email ? `?email=${encodeURIComponent(email)}` : ""}`} className="underline">
            {t("login")}
          </Link>
        </p>
      </div>
    </div>
  );
}
