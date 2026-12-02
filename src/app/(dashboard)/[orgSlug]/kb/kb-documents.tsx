"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import posthog from "posthog-js";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { UploadCloud } from "lucide-react";
import {
  confirmKbUpload,
  createKbUpload,
  deleteKbDocument,
  listKbDocuments,
  retryKbDocument,
  type KbDocumentRow,
} from "./actions";
import { KB_ALLOWED_EXTENSIONS } from "@/lib/kb-mime";

interface Props {
  orgSlug: string;
  initialDocuments: KbDocumentRow[];
  initialUsage: {
    fileCount: number;
    totalBytes: number;
    maxFiles: number;
    maxTotalBytes: number;
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Aguardando";
    case "processing":
      return "Processando";
    case "ready":
      return "Pronto";
    case "failed":
      return "Falhou";
    default:
      return status;
  }
}

function statusColor(status: string): "success" | "error" | "warning" | "default" {
  switch (status) {
    case "ready":
      return "success";
    case "failed":
      return "error";
    case "processing":
    case "pending":
      return "warning";
    default:
      return "default";
  }
}

export function KbDocuments({
  orgSlug,
  initialDocuments,
  initialUsage,
}: Props) {
  const [documents, setDocuments] = useState(initialDocuments);
  const [usage, setUsage] = useState(initialUsage);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isUploading, startUpload] = useTransition();
  const [pendingAction, startAction] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const result = await listKbDocuments(orgSlug);
    if (!result.error && result.documents && result.usage) {
      setDocuments(result.documents);
      setUsage(result.usage);
    }
  }, [orgSlug]);

  useEffect(() => {
    const hasActive = documents.some(
      (doc) => doc.status === "pending" || doc.status === "processing",
    );
    if (!hasActive) return;

    const interval = setInterval(() => {
      void refresh();
    }, 3000);

    return () => clearInterval(interval);
  }, [documents, refresh]);

  function showMessage(type: "success" | "error", text: string) {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  }

  function handleFileSelect(file: File) {
    startUpload(async () => {
      const createResult = await createKbUpload(orgSlug, {
        filename: file.name,
        mimeType: file.type,
        size: file.size,
      });

      if (createResult.error || !createResult.uploadUrl || !createResult.documentId) {
        showMessage("error", createResult.error ?? "Falha ao iniciar upload.");
        return;
      }

      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
        posthog.capture("kb_document_upload_started", {
          org_slug: orgSlug,
          filename: file.name,
          size: file.size,
        });
      }

      const uploadResponse = await fetch(createResult.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          ...(createResult.token ? { "x-upsert": "true" } : {}),
        },
        body: file,
      });

      if (!uploadResponse.ok) {
        await deleteKbDocument(orgSlug, createResult.documentId);
        showMessage("error", "Falha ao enviar arquivo para o storage.");
        await refresh();
        return;
      }

      const confirmResult = await confirmKbUpload(orgSlug, createResult.documentId);
      if (confirmResult.error) {
        showMessage("error", confirmResult.error);
      } else {
        showMessage("success", "Arquivo enviado. Processamento iniciado.");
      }

      await refresh();
    });
  }

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFileSelect(file);
    e.target.value = "";
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelect(file);
  }

  function handleDelete(documentId: string) {
    startAction(async () => {
      const result = await deleteKbDocument(orgSlug, documentId);
      if (result.error) {
        showMessage("error", result.error);
        return;
      }
      if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
        posthog.capture("kb_document_deleted", { org_slug: orgSlug, document_id: documentId });
      }
      showMessage("success", "Documento removido.");
      await refresh();
    });
  }

  function handleRetry(documentId: string) {
    startAction(async () => {
      const result = await retryKbDocument(orgSlug, documentId);
      if (result.error) {
        showMessage("error", result.error);
        return;
      }
      showMessage("success", "Reprocessamento iniciado.");
      await refresh();
    });
  }

  const accept = KB_ALLOWED_EXTENSIONS.join(",");

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6">Documentos</Typography>
        <Typography variant="body2" color="text.secondary">
          Envie PDF, DOCX, TXT, MD ou CSV. O agente consulta estes documentos via busca semântica.
        </Typography>
      </Box>

      <Box
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        sx={{
          border: 2,
          borderStyle: "dashed",
          borderColor: "divider",
          borderRadius: 3,
          p: 4,
          textAlign: "center",
          cursor: "pointer",
          bgcolor: "background.paper",
          transition: "border-color .2s, background-color .2s",
          "&:hover": { borderColor: "primary.main" },
        }}
      >
        <input ref={inputRef} type="file" accept={accept} hidden onChange={onInputChange} disabled={isUploading} />
        <UploadCloud size={24} style={{ opacity: 0.7 }} />
        <Typography sx={{ fontWeight: 600, mt: 1 }}>
          {isUploading ? "Enviando arquivo…" : "Arraste um arquivo ou clique para selecionar"}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Máx. 10 MB · PDF, DOCX, TXT, MD, CSV
        </Typography>
      </Box>

      <Typography variant="caption" color="text.secondary">
        {usage.fileCount}/{usage.maxFiles} arquivos · {formatBytes(usage.totalBytes)} / {formatBytes(usage.maxTotalBytes)}
      </Typography>

      {message && <Alert severity={message.type}>{message.text}</Alert>}

      {documents.length > 0 && (
        <Paper variant="outlined">
          {documents.map((doc, i) => (
            <Box
              key={doc.id}
              sx={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 2,
                p: 1.5,
                borderTop: i === 0 ? 0 : 1,
                borderColor: "divider",
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap sx={{ fontWeight: 600, fontSize: 14 }}>
                  {doc.filename}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatBytes(doc.file_size_bytes)}
                  {doc.char_count != null ? ` · ${doc.char_count.toLocaleString()} caracteres` : ""}
                  {doc.chunk_count > 0 ? ` · ${doc.chunk_count} trechos` : ""}
                </Typography>
                {doc.error_message && (
                  <Typography variant="caption" color="error" sx={{ display: "block" }}>
                    {doc.error_message}
                  </Typography>
                )}
              </Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
                <Chip size="small" color={statusColor(doc.status)} label={statusLabel(doc.status)} />
                {doc.status === "failed" && (
                  <Button size="small" variant="outlined" disabled={pendingAction} onClick={() => handleRetry(doc.id)}>
                    Tentar de novo
                  </Button>
                )}
                <Button size="small" color="error" disabled={pendingAction} onClick={() => handleDelete(doc.id)}>
                  Excluir
                </Button>
              </Stack>
            </Box>
          ))}
        </Paper>
      )}
    </Stack>
  );
}
