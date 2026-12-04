"use client";

import { firstError, PASSWORD_MIN_LENGTH, signupSchema } from "@/lib/form-schemas";
import NextLink from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { AuthCard } from "@/components/mui/auth-card";
import { createSupabaseBrowserClient } from "@/infrastructure/repositories/supabase-browser";
import { buildAuthCallbackUrl } from "@/lib/app-url";
import { getAuthCallbackRedirectTarget } from "@/lib/auth-routes";

type Mode = "login" | "signup";

interface LoginFormProps {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** Self-service signup (PUBLIC_SIGNUP_ENABLED). Off: companies join by invite only. */
  allowSignup?: boolean;
  /** Opens on "Criar conta" (came from a plan on the landing page, or ?mode=signup). */
  startInSignup?: boolean;
}

/** Same-origin path from ?next= (e.g. back to an invite link after logging in). */
function nextTarget(): string {
  if (typeof window === "undefined") return "/";
  return getAuthCallbackRedirectTarget(new URLSearchParams(window.location.search).get("next"));
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export function LoginForm({ supabaseUrl, supabaseAnonKey, allowSignup = false, startInSignup = false }: LoginFormProps) {
  const router = useRouter();
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const supabase = useMemo(
    () => createSupabaseBrowserClient(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey],
  );

  const [mode, setMode] = useState<Mode>(startInSignup && allowSignup ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const track = Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setConfirmMsg(null);

    if (mode === "signup" && allowSignup) {
      const invalid = firstError(signupSchema.safeParse({ email, password }));
      if (invalid) {
        setError(invalid);
        setLoading(false);
        return;
      }
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: buildAuthCallbackUrl(window.location.origin) },
      });
      if (signUpError) {
        setError(signUpError.message);
        if (track) posthog.captureException(signUpError, { mode: "signup" });
      } else {
        if (track) posthog.capture("signup_completed", { mode: "signup" });
        setConfirmMsg(t("confirmEmailSent"));
      }
    } else {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(signInError.message);
        if (track) posthog.captureException(signInError, { mode: "login" });
      } else {
        if (track && data.user) {
          posthog.identify(data.user.id, data.user.email ? { email: data.user.email } : undefined);
          posthog.capture("user_signed_in", { mode: "login" });
        }
        router.push(nextTarget());
        router.refresh();
      }
    }
    setLoading(false);
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    setError(null);
    const callback = new URL(buildAuthCallbackUrl(window.location.origin));
    const next = nextTarget();
    if (next !== "/") callback.searchParams.set("next", next);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback.toString() },
    });
    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
    }
  }

  const isSignup = mode === "signup" && allowSignup;

  return (
    <AuthCard
      title={isSignup ? t("signup") : t("login")}
      description={isSignup ? t("signupDescription") : t("loginDescription")}
    >
      {confirmMsg ? (
        <Stack spacing={2}>
          <Alert severity="success">{confirmMsg}</Alert>
          <Button
            variant="outlined"
            fullWidth
            onClick={() => {
              setMode("login");
              setConfirmMsg(null);
            }}
          >
            {t("goToLogin")}
          </Button>
        </Stack>
      ) : (
        <Stack spacing={2}>
          <Button variant="outlined" fullWidth startIcon={<GoogleIcon />} onClick={handleGoogleSignIn} disabled={loading}>
            {t("continueWithGoogle")}
          </Button>

          <Divider>
            <Typography variant="caption" color="text.secondary" sx={{ textTransform: "uppercase" }}>
              {tc("or")}
            </Typography>
          </Divider>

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
            <Box>
              <TextField
                label={t("password")}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("passwordMinLength")}
                required
                fullWidth
                autoComplete={isSignup ? "new-password" : "current-password"}
                size="small"
                slotProps={{ htmlInput: { minLength: mode === "signup" ? PASSWORD_MIN_LENGTH : undefined, "data-sensitive": true } }}
              />
              {!isSignup && (
                <Link component={NextLink} href="/forgot-password" variant="caption" sx={{ display: "inline-block", mt: 0.75 }}>
                  {t("forgotPassword")}
                </Link>
              )}
            </Box>
            {error && <Alert severity="error">{error}</Alert>}
            <Button type="submit" variant="contained" color="secondary" fullWidth disabled={loading}>
              {loading ? t("waitingLogin") : isSignup ? t("signup") : t("login")}
            </Button>
          </Stack>

          {allowSignup ? (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
              {isSignup ? t("hasAccount") : t("noAccount")}{" "}
              <Link
                component="button"
                type="button"
                variant="body2"
                onClick={() => {
                  setMode(isSignup ? "login" : "signup");
                  setError(null);
                }}
              >
                {isSignup ? t("login") : t("signup")}
              </Link>
            </Typography>
          ) : (
            <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
              O acesso ao Inboxy é por convite. Peça um convite ao administrador da sua empresa.
            </Typography>
          )}
        </Stack>
      )}
    </AuthCard>
  );
}
