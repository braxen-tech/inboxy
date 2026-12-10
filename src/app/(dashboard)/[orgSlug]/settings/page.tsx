import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getOrgBySlug } from "@/lib/get-org";
import { requireOrgAdmin } from "@/lib/authz-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_settings")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {value}
      </Typography>
    </Box>
  );
}

export default async function SettingsPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdmin(orgSlug);
  if (!auth.ok) notFound();
  const [org, t] = await Promise.all([getOrgBySlug(orgSlug), getTranslations("settings")]);
  if (!org) notFound();

  return (
    <Stack spacing={3}>
      <Typography variant="h5">{t("title")}</Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {t("organization")}
        </Typography>
        <Stack spacing={2} divider={<Divider flexItem />}>
          <Field label={t("orgName")} value={org.name} />
          <Field label={t("orgSlug")} value={org.slug} />
          <Field label={t("language")} value={org.language} />
        </Stack>
      </Paper>
    </Stack>
  );
}
