"use client";

import { firstError, newPasswordSchema, PASSWORD_MIN_LENGTH } from "@/lib/form-schemas";
import NextLink from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { AuthCard } from "@/components/mui/auth-card";
import { createSupabaseBrowserClient } from "@/infrastructure/repositories/supabase-browser";
import { authErrorMessage } from "@/lib/auth-errors";

interface ResetPasswordFormProps {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function ResetPasswordForm({ supabaseUrl, supabaseAnonKey }: ResetPasswordFormProps) {
  const router = useRouter();
  const t = useTranslations("auth");
  const supabase = useMemo(
    () => createSupabaseBrowserClient(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey],
  );

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => {
      setHasSession(!!session);
      setCheckingSession(false);
    });
  }, [supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const invalid = firstError(newPasswordSchema.safeParse({ password, confirm: confirmPassword }));
    if (invalid) {
      setError(invalid);
      return;
    }
    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(authErrorMessage(updateError));
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.captureException(updateError, { flow: "password_reset_confirm" });
    } else {
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) posthog.capture("password_reset_completed");
      router.push("/");
      router.refresh();
    }
    setLoading(false);
  }

  return (
    <AuthCard title={t("resetPasswordTitle")} description={t("resetPasswordDescription")}>
      {checkingSession ? (
        <Typography variant="body2" color="text.secondary">
          {t("waitingLogin")}
        </Typography>
      ) : !hasSession ? (
        <Stack spacing={2}>
          <Alert severity="warning">O link de redefinição expirou ou já foi usado. Peça um novo.</Alert>
          <Button component={NextLink} href="/forgot-password" variant="outlined" fullWidth>
            {t("sendResetLink")}
          </Button>
        </Stack>
      ) : (
        <Stack component="form" spacing={2} onSubmit={handleSubmit}>
          <TextField
            label={t("newPassword")}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("passwordMinLength")}
            required
            autoComplete="new-password"
            size="small"
            slotProps={{ htmlInput: { minLength: PASSWORD_MIN_LENGTH, "data-sensitive": true } }}
          />
          <TextField
            label={t("confirmPassword")}
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder={t("passwordMinLength")}
            required
            autoComplete="new-password"
            size="small"
            slotProps={{ htmlInput: { minLength: PASSWORD_MIN_LENGTH, "data-sensitive": true } }}
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" color="secondary" fullWidth disabled={loading}>
            {loading ? t("waitingLogin") : t("saveNewPassword")}
          </Button>
        </Stack>
      )}
    </AuthCard>
  );
}
