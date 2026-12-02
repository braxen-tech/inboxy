import { getOrgBySlug } from "@/lib/get-org";
import { notFound } from "next/navigation";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { KbEditor } from "./kb-editor";
import { KbDocuments } from "./kb-documents";
import { KbAgentTest } from "./kb-agent-test";
import { listKbDocuments } from "./actions";

interface Props {
  params: Promise<{ orgSlug: string }>;
}

export default async function KbPage({ params }: Props) {
  const { orgSlug } = await params;
  const auth = await requireOrgAdminWithModule(orgSlug, "atendimento");
  if (!auth.ok) notFound();
  const org = await getOrgBySlug(orgSlug);
  if (!org) notFound();

  const docsResult = await listKbDocuments(orgSlug);
  const documents = docsResult.documents ?? [];
  const hasReadyDocuments = documents.some((doc) => doc.status === "ready");
  const hasManualKb = Boolean(org.knowledge_base?.trim());
  const usage = docsResult.usage ?? {
    fileCount: 0,
    totalBytes: 0,
    maxFiles: 5,
    maxTotalBytes: 25 * 1024 * 1024,
  };

  return (
    <Stack spacing={4}>
      <Box>
        <Typography variant="h5">Base de conhecimento</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Escreva informações essenciais e envie documentos. O agente usa o texto abaixo diretamente e consulta os
          documentos indexados quando necessário.
        </Typography>
      </Box>

      <KbDocuments orgSlug={orgSlug} initialDocuments={documents} initialUsage={usage} />

      <KbAgentTest orgSlug={orgSlug} hasReadyDocuments={hasReadyDocuments} hasManualKb={hasManualKb} />

      <Stack spacing={1.5}>
        <Typography variant="h6">Texto manual</Typography>
        <KbEditor orgId={org.id} orgSlug={orgSlug} initialValue={org.knowledge_base ?? ""} />
      </Stack>
    </Stack>
  );
}
