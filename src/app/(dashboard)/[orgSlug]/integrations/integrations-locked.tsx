import { useTranslations } from "next-intl";
import NextLink from "next/link";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Lock } from "lucide-react";

/** Shown instead of the channel cards until the AI has instructions. */
export function IntegrationsLocked({ orgSlug }: { orgSlug: string }) {
  const t = useTranslations("integrationsLocked");
  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 4 }, maxWidth: 640 }}>
      <Box
        aria-hidden
        sx={{ width: 44, height: 44, borderRadius: "50%", display: "grid", placeItems: "center", bgcolor: "action.selected", mb: 2 }}
      >
        <Lock size={20} />
      </Box>
      <Typography variant="h6">{t("teachTheAiBefore")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        {t("asSoonAsA")}
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Button component={NextLink} href={`/${orgSlug}/agent`} variant="contained" color="secondary">
          {t("fillInTheAi")}
        </Button>
        <Button component={NextLink} href={`/${orgSlug}/getting-started`} color="inherit">
          {t("seeGettingStarted")}
        </Button>
      </Stack>
    </Paper>
  );
}
