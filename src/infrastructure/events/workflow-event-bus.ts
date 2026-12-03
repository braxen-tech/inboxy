import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import type { DomainEvent, EventBus } from "@/domain/ports";
import { processMessageWorkflow } from "@/workflows/process-message";
import { ingestKbDocumentWorkflow } from "@/workflows/ingest-kb-document";
import { ensureFollowupTicker } from "@/workflows/start";

/** Same message or document twice (webhook retries) → one run: the token stays claimed for a day. */
function once(token: string) {
  return { experimental_hook: { token, experimental_minRetention: "1d" as const } };
}

async function ignoreDuplicate(run: Promise<unknown>): Promise<void> {
  try {
    await run;
  } catch (err) {
    if (err instanceof HookConflictError) return;
    throw err;
  }
}

/** Domain events → Vercel Workflow runs (replaces the Inngest event bus). */
export class WorkflowEventBus implements EventBus {
  async emit(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case "message.received":
        await ignoreDuplicate(
          start(
            processMessageWorkflow,
            [
              {
                orgId: String(event.payload.orgId),
                conversationId: String(event.payload.conversationId),
                messageId: String(event.payload.messageId),
                correlationId: event.payload.correlationId,
              },
            ],
            once(`message.received:${event.payload.messageId}`),
          ),
        );
        await ensureFollowupTicker();
        return;
      case "kb.document.uploaded":
        // Re-processing a document is a new upload, so this token is only held while the run is active.
        await ignoreDuplicate(
          start(ingestKbDocumentWorkflow, [String(event.payload.orgId), event.payload.documentId], {
            experimental_hook: { token: `kb.document.uploaded:${event.payload.documentId}` },
          }),
        );
        return;
      default:
        return; // message.sent has no consumer
    }
  }
}
