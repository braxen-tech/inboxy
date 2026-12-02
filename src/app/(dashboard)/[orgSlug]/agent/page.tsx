import { getOrgBySlug } from "@/lib/get-org";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { notFound } from "next/navigation";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { AgentForm } from "./agent-form";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function AgentPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">Agente de IA</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Configure a personalidade e o comportamento do agente de IA.
        </Typography>
      </Box>
      <AgentForm
        orgId={org.id}
        orgSlug={orgSlug}
        initialPrompt={org.system_prompt ?? ""}
        initialFollowupEnabled={org.followup_enabled ?? false}
        initialFollowupIdleMinutes={normalizeFollowupIdleMinutes(org.followup_idle_minutes ?? 60)}
      />
    </Stack>
  );
}
