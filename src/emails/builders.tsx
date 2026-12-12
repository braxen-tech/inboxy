/**
 * Server-side builders: each Inboxy e-mail as { subject, html, text }, rendered from a React Email template.
 * Import this only from server code (services, workflows, route handlers): never from a client component or the middleware.
 */
import { parseBroadcastText, firstName as firstNameOf, type FeaturedItem } from "@/lib/audience";
import { handoffEmailParts, type HandoffEmailInput } from "@/lib/handoff-email-content";
import { notificationEmailParts, type NotificationContent, type NotificationEvent } from "@/lib/notifications";
import type { OpsAlert } from "@/lib/ops-alert";
import { trialEmailParts, type TrialEmailInput } from "@/lib/trial-email-content";
import { renderEmail, type RenderedEmail } from "./render";
import { BroadcastEmail } from "./templates/broadcast";
import { HandoffEmail } from "./templates/handoff";
import { InviteEmail } from "./templates/invite";
import { LiveEmail, type LiveEmailProps } from "./templates/live";
import { NotificationEmail } from "./templates/notification";
import { OpsAlertEmail } from "./templates/ops-alert";
import { PurchaseEmail, type PurchaseEmailProps } from "./templates/purchase";
import { StoreSaleEmail, type StoreSaleEmailProps } from "./templates/store-sale";
import { TrialEmail } from "./templates/trial";

export type { RenderedEmail };

export function notificationEmail(
  event: Pick<NotificationEvent, "type">,
  content: NotificationContent,
  opts: { appUrl: string; orgName: string; platform: boolean },
): Promise<RenderedEmail> {
  const { subject, props } = notificationEmailParts(event, content, opts);
  return renderEmail(subject, <NotificationEmail {...props} />);
}

export function handoffEmail(input: HandoffEmailInput): Promise<RenderedEmail> {
  const { subject, props } = handoffEmailParts(input);
  return renderEmail(subject, <HandoffEmail {...props} />);
}

/** Null when this e-mail is not sent to this kind of company. */
export async function trialEmail(input: TrialEmailInput): Promise<RenderedEmail | null> {
  const parts = trialEmailParts(input);
  return parts ? renderEmail(parts.subject, <TrialEmail {...parts.props} />) : null;
}

export function opsAlertEmail(alert: OpsAlert): Promise<RenderedEmail> {
  return renderEmail(alert.subject, <OpsAlertEmail {...alert.props} />);
}

export function inviteEmail(p: { orgName: string; what: string; link: string; ttlDays: number }): Promise<RenderedEmail> {
  return renderEmail(`Convite para ${p.orgName} no Inboxy`, <InviteEmail orgName={p.orgName} what={p.what} link={p.link} ttlDays={p.ttlDays} />);
}

export function purchaseEmail(subject: string, props: PurchaseEmailProps): Promise<RenderedEmail> {
  return renderEmail(subject, <PurchaseEmail {...props} />);
}

export function storeSaleEmail(subject: string, props: StoreSaleEmailProps): Promise<RenderedEmail> {
  return renderEmail(subject, <StoreSaleEmail {...props} />);
}

export function liveEmail(subject: string, props: LiveEmailProps): Promise<RenderedEmail> {
  return renderEmail(subject, <LiveEmail {...props} />);
}

/** One recipient's campaign: the company's text (as the creator wrote it) in the Inboxy frame. */
export function broadcastEmail(input: {
  subject: string;
  text: string;
  companyName: string;
  recipientName: string | null;
  unsubscribeUrl: string;
  featured?: FeaturedItem | null;
}): Promise<RenderedEmail> {
  const blocks = parseBroadcastText(input.text, firstNameOf(input.recipientName));
  const firstLine = blocks[0]?.[0]?.map((p) => (p.type === "link" ? p.label : p.value)).join("") ?? "";
  return renderEmail(
    input.subject,
    <BroadcastEmail
      companyName={input.companyName}
      preview={firstLine.slice(0, 140)}
      blocks={blocks}
      featured={input.featured}
      unsubscribeUrl={input.unsubscribeUrl}
    />,
  );
}
