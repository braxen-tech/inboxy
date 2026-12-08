"use client";

import NextLink from "next/link";
import { useMemo, useState } from "react";
import posthog from "posthog-js";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { AuthCard } from "@/components/mui/auth-card";
import { createSupabaseBrowserClient } from "@/infrastructure/repositories/supabase-browser";
import { buildPasswordResetRedirectUrl } from "@/lib/app-url";
import { authErrorMessage } from "@/lib/auth-errors";

interface ForgotPasswordFormProps {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function ForgotPasswordForm({ supabaseUrl, supabaseAnonKey }: ForgotPasswordFormProps) {
  const t = useTranslations("auth");
  const supabase = useMemo(
    () => createSupabaseBrowserClient(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey],
  );

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: buildPasswordResetRedirectUrl(window.location.origin),
    });

    if (resetError) {
      setError(authErrorMessage(resetError));
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.captureException(resetError, { flow: "password_reset_request" });
    } else {
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("password_reset_requested");
      setSent(true);
    }
    setLoading(false);
  }

  return (
    <AuthCard title={t("forgotPasswordTitle")} description={t("forgotPasswordDescription")}>
      {sent ? (
        <Stack spacing={2}>
          <Alert severity="success">{t("resetLinkSent")}</Alert>
          <Button component={NextLink} href="/login" variant="outlined" fullWidth>
            {t("goToLogin")}
          </Button>
        </Stack>
      ) : (
        <Stack component="form" spacing={2} onSubmit={handleSubmit}>
          <TextField
            label={t("email")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("emailPlaceholder")}
            required
            autoComplete="email"
            size="small"
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" color="secondary" fullWidth disabled={loading}>
            {loading ? t("waitingLogin") : t("sendResetLink")}
          </Button>
          <Link component={NextLink} href="/login" variant="body2" sx={{ textAlign: "center" }}>
            {t("goToLogin")}
          </Link>
        </Stack>
      )}
    </AuthCard>
  );
}
