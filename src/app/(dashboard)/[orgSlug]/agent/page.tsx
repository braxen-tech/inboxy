import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { parseLeadCapture } from "@/lib/lead-capture";
import { notFound } from "next/navigation";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getOrgBySlug } from "@/lib/get-org";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { initialKnowledgeProfile, normalizeKnowledgeExtras } from "@/lib/knowledge-profile";
import { AgentTabs } from "./agent-tabs";
import { normalizeAgentTab } from "./agent-tab-ids";
import { InstructionsForm, type InitialService } from "./instructions-form";
import { KbDocuments } from "../kb/kb-documents";
import { KbAgentTest } from "../kb/kb-agent-test";
import { listKbDocuments } from "../kb/actions";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_aiagent")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function AgentPage({ params, searchParams }: Props) {
  const t = await getTranslations("agentPage");
  const { orgSlug } = await params;
  const { tab } = await searchParams;
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) notFound();
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const docsResult = await listKbDocuments(orgSlug);
  const documents = docsResult.documents ?? [];
  const usage = docsResult.usage ?? { fileCount: 0, totalBytes: 0, maxFiles: 5, maxTotalBytes: 25 * 1024 * 1024 };
  const db = getAdminClient();
  // Both return nothing until migration 00051 is applied.
  const [{ data: services }, { data: payConn }] = await Promise.all([
    db.from("services").select("id, name, description, price_cents, duration_minutes, capacity").eq("organization_id", org.id).eq("active", true).order("sort").order("created_at"),
    db.from("payment_connections").select("status").eq("organization_id", org.id).eq("is_default", true).maybeSingle(),
  ]);
  const initialTab = normalizeAgentTab(tab);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">{t("aiAgent")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t("tellTheAiAbout")}
        </Typography>
      </Box>

      <AgentTabs
        initialTab={initialTab}
        panels={{
          instrucoes: (
            <InstructionsForm
              orgId={org.id}
              orgSlug={orgSlug}
              paymentsActive={payConn?.status === "active"}
              initial={{
                systemPrompt: org.system_prompt ?? "",
                knowledge: initialKnowledgeProfile(org.knowledge_profile, org.knowledge_base),
                extras: normalizeKnowledgeExtras(org.knowledge_profile),
                services: (services ?? []) as InitialService[],
                paymentRules: org.payment_rules ?? "",
                followupEnabled: org.followup_enabled ?? false,
                followupIdleMinutes: org.followup_idle_minutes ?? 60,
                leadCapture: parseLeadCapture(org.lead_capture),
              }}
              documentsSlot={<KbDocuments orgSlug={orgSlug} initialDocuments={documents} initialUsage={usage} />}
            />
          ),
          testar: (
            <Box>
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
