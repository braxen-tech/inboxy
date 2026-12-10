import { getTranslations } from "next-intl/server";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { SignOutButton } from "@/components/sign-out-button";

/** Shown instead of the dashboard when the platform admin suspended the company. */
export async function SuspendedNotice({ orgName }: { orgName: string }) {
  const t = await getTranslations("suspended");
  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", px: 2 }}>
      <Box sx={{ maxWidth: 420, textAlign: "center" }}>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          {t("title")}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          {t.rich("body", { org: orgName, strong: (c: React.ReactNode) => <strong>{c}</strong> })}
        </Typography>
        <SignOutButton variant="outline">Sair</SignOutButton>
      </Box>
    </Box>
  );
}
