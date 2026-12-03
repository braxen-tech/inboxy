import { notFound } from "next/navigation";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getOrgBySlug } from "@/lib/get-org";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { initialKnowledgeProfile } from "@/lib/knowledge-profile";
import { AgentForm } from "./agent-form";
import { AgentTabs } from "./agent-tabs";
import { AGENT_TABS, type AgentTab } from "./agent-tab-ids";
import { KnowledgeForm } from "./knowledge-form";
import { KbDocuments } from "../kb/kb-documents";
import { KbAgentTest } from "../kb/kb-agent-test";
import { listKbDocuments } from "../kb/actions";
import { PaymentRulesForm, ServicesEditor, type ServiceRow } from "../payments/services-editor";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function AgentPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { tab } = await searchParams;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const docsResult = await listKbDocuments(orgSlug);
  const documents = docsResult.documents ?? [];
  const usage = docsResult.usage ?? { fileCount: 0, totalBytes: 0, maxFiles: 5, maxTotalBytes: 25 * 1024 * 1024 };
  const db = getAdminClient();
  // Both return nothing until migration 00051 is applied.
  const [{ data: services }, { data: payConn }] = await Promise.all([
    db.from("services").select("id, name, description, price_cents, duration_minutes").eq("organization_id", org.id).eq("active", true).order("sort").order("created_at"),
    db.from("payment_connections").select("status").eq("organization_id", org.id).eq("is_default", true).maybeSingle(),
  ]);
  const initialTab: AgentTab = (AGENT_TABS as readonly string[]).includes(tab ?? "") ? (tab as AgentTab) : "comportamento";

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">Agente de IA</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Defina como o agente conversa, o que ele sabe sobre o seu negócio e teste as respostas.
        </Typography>
      </Box>

      <AgentTabs
        initialTab={initialTab}
        panels={{
          comportamento: (
            <Stack spacing={4}>
            <AgentForm
              orgId={org.id}
              orgSlug={orgSlug}
              initialPrompt={org.system_prompt ?? ""}
              initialFollowupEnabled={org.followup_enabled ?? false}
              initialFollowupIdleMinutes={normalizeFollowupIdleMinutes(org.followup_idle_minutes ?? 60)}
            />
            <Box sx={{ maxWidth: 760 }}>
              <PaymentRulesForm orgSlug={orgSlug} initialRules={org.payment_rules ?? ""} />
            </Box>
            </Stack>
          ),
          conhecimento: (
            <Stack spacing={4} sx={{ maxWidth: 760 }}>
              <KnowledgeForm
                orgId={org.id}
                orgSlug={orgSlug}
                initialProfile={initialKnowledgeProfile(org.knowledge_profile, org.knowledge_base)}
              />
              <ServicesEditor
                orgSlug={orgSlug}
                services={(services ?? []) as ServiceRow[]}
                paymentsActive={payConn?.status === "active"}
              />
              <KbDocuments orgSlug={orgSlug} initialDocuments={documents} initialUsage={usage} />
            </Stack>
          ),
          testar: (
            <Box sx={{ maxWidth: 760 }}>
              <KbAgentTest
                orgSlug={orgSlug}
                hasReadyDocuments={documents.some((d) => d.status === "ready")}
                hasManualKb={Boolean(org.knowledge_base?.trim())}
              />
            </Box>
          ),
        }}
      />
    </Stack>
  );
}
