"use client";
import { useTranslations } from "next-intl";

import { firstError, newPasswordSchema, PASSWORD_MIN_LENGTH } from "@/lib/form-schemas";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { SignOutButton } from "@/components/sign-out-button";
import { acceptAsCurrentUserAction, acceptWithPasswordAction } from "./actions";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", px: 2, bgcolor: "background.default" }}>
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 440, p: { xs: 3, sm: 4 } }}>
        <Typography sx={{ fontWeight: 800, fontSize: 18, mb: 3 }}>Inboxy</Typography>
        {children}
      </Paper>
    </Box>
  );
}

export function InviteUnavailable({ message }: { message: string }) {
  const t = useTranslations("invite");
  return (
    <Shell>
      <Typography variant="h5" sx={{ mb: 1 }}>
        {t("inviteUnavailable")}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        {message}
      </Typography>
      <Button component={Link} href="/login" variant="outlined">
        {t("goToSignIn")}
      </Button>
    </Shell>
  );
}

export function AcceptInviteForm({
  token,
  orgName,
  email,
  role,
  suggestedName,
  loggedInEmail,
}: {
  token: string;
  orgName: string;
  email: string;
  role: "admin" | "agent" | "viewer";
  suggestedName: string;
  loggedInEmail: string | null;
}) {
  const t = useTranslations("invite");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [fullName, setFullName] = useState(suggestedName);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const roleText = role === "admin" ? t("roleAdmin") : role === "viewer" ? t("roleViewer") : t("roleAgent");
  const loginHref = `/login?next=${encodeURIComponent(`/invite/${token}`)}`;
  const sameUser = loggedInEmail?.toLowerCase() === email.toLowerCase();

  const header = (
    <>
      <Typography variant="h5" sx={{ mb: 1 }}>
        {t("inviteTo", { org: orgName })}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        {t.rich("invitedAs", { role: roleText, strong: (c) => <strong>{c}</strong> })}
      </Typography>
    </>
  );

  if (loggedInEmail && !sameUser) {
    return (
      <Shell>
        {header}
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t.rich("wrongUser", { email, current: loggedInEmail, strong: (c) => <strong>{c}</strong> })}
        </Alert>
        <SignOutButton variant="outline" next={`/invite/${token}`}>{t("signOut")}</SignOutButton>
      </Shell>
    );
  }

  if (sameUser) {
    return (
      <Shell>
        {header}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Button
          variant="contained"
          color="secondary"
          fullWidth
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await acceptAsCurrentUserAction(token);
              if ("error" in res && res.error) setError(res.error);
              else if ("redirectTo" in res && res.redirectTo) router.replace(res.redirectTo);
            })
          }
        >
          {pending ? t("joining") : t("acceptAndEnter", { org: orgName })}
        </Button>
      </Shell>
    );
  }

  return (
    <Shell>
      {header}
      <Stack
        component="form"
        spacing={2}
        onSubmit={(e) => {
          e.preventDefault();
          const invalid = firstError(newPasswordSchema.safeParse({ password, confirm }));
          if (invalid) {
            setError(invalid);
            return;
          }
          start(async () => {
            setError(null);
            const res = await acceptWithPasswordAction({ token, fullName, password });
            if ("error" in res && res.error) {
              setError(res.error);
              setNeedsLogin(Boolean("needsLogin" in res && res.needsLogin));
            } else if ("redirectTo" in res && res.redirectTo) {
              router.replace(res.redirectTo);
              router.refresh();
            }
          });
        }}
      >
        <TextField label={t("eMail")} value={email} size="small" slotProps={{ input: { readOnly: true } }} />
        <TextField label={t("yourName")} required size="small" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <TextField
          label={t("createAPassword")}
          type="password"
          required
          size="small"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          helperText={t("atLeast8Characters")}
          slotProps={{ htmlInput: { minLength: PASSWORD_MIN_LENGTH, "data-sensitive": true } }}
        />
        <TextField
          label={t("confirmPassword")}
          type="password"
          required
          size="small"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          slotProps={{ htmlInput: { minLength: PASSWORD_MIN_LENGTH, "data-sensitive": true } }}
        />
        {error && (
          <Alert
            severity="error"
            action={
              needsLogin ? (
                <Button component={Link} href={loginHref} size="small" color="inherit">
                  Entrar
                </Button>
              ) : undefined
            }
          >
            {error}
          </Alert>
        )}
        <Button type="submit" variant="contained" color="secondary" disabled={pending}>
          {pending ? t("creatingAccess") : t("createAccessAndJoin")}
        </Button>
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
          {t.rich("haveAccount", { link: (c) => <Link href={loginHref}>{c}</Link> })}
        </Typography>
      </Stack>
    </Shell>
  );
}
