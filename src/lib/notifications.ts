/**
 * Notifications (pure rules, no I/O): which events exist, who hears about each one, by which channel, and what the
 * notice says. The service (`src/application/services/notifications.ts`) does the I/O.
 */

/** Who hears about an event by default. "members" = only the members the event names (e.g. a handoff). */
type Audience = "admins" | "members";

interface EventSpec {
  audience: Audience;
  /** Also e-mail Braxen staff (PLATFORM_ADMIN_EMAILS). */
  platform: boolean;
  /** E-mail the company by default (the company can turn it off in Settings when `emailToggle`). */
  emailDefault: boolean;
  /** Shown in Settings → Notificações as an on/off switch. Off = always uses emailDefault. */
  emailToggle: boolean;
}

export const NOTIFICATION_EVENTS = {
  sale_created: { audience: "admins", platform: false, emailDefault: true, emailToggle: true },
  sale_refunded: { audience: "admins", platform: false, emailDefault: true, emailToggle: true },
  enrollment_created: { audience: "admins", platform: false, emailDefault: false, emailToggle: true },
  lead_hot: { audience: "admins", platform: false, emailDefault: false, emailToggle: true },
  handoff_requested: { audience: "members", platform: false, emailDefault: true, emailToggle: true },
  channel_disconnected: { audience: "admins", platform: true, emailDefault: true, emailToggle: true },
  ai_failure: { audience: "admins", platform: true, emailDefault: false, emailToggle: true },
  domain_active: { audience: "admins", platform: false, emailDefault: true, emailToggle: true },
  domain_error: { audience: "admins", platform: false, emailDefault: true, emailToggle: true },
  // The company's own Inboxy plan: always e-mailed (access is at stake).
  plan_payment_failed: { audience: "admins", platform: true, emailDefault: true, emailToggle: false },
  plan_canceled: { audience: "admins", platform: true, emailDefault: true, emailToggle: false },
} as const satisfies Record<string, EventSpec>;

export type NotificationEventType = keyof typeof NOTIFICATION_EVENTS;
export const NOTIFICATION_EVENT_TYPES = Object.keys(NOTIFICATION_EVENTS) as NotificationEventType[];
/** Events with a switch in Settings, in the order shown. */
export const TOGGLEABLE_EVENT_TYPES = NOTIFICATION_EVENT_TYPES.filter((t) => NOTIFICATION_EVENTS[t].emailToggle);

export type NotificationData = Record<string, string | number | boolean | null | undefined>;

export interface NotificationEvent {
  type: NotificationEventType;
  /** Company the event belongs to. */
  orgId: string;
  /** Unique per occurrence (Stripe event, enrollment id, connection + day): retries send nothing new. */
  key: string;
  data?: NotificationData;
  /** audience "members": who gets it (user ids). Ignored for "admins". */
  userIds?: string[];
  /** A member who caused the event (e.g. assigned to themselves): not notified. */
  excludeUserId?: string | null;
  /** Ready-made e-mail (keeps an existing template); otherwise built from the notice. */
  email?: { subject: string; html: string; text?: string };
}

export function dedupeKey(event: Pick<NotificationEvent, "type" | "key">): string {
  return `${event.type}:${event.key}`.slice(0, 300);
}

export type EmailPrefs = Partial<Record<NotificationEventType, boolean>>;

/** Keeps only known, toggleable events with boolean values (whatever the client or the column holds). */
export function sanitizeEmailPrefs(raw: unknown): EmailPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: EmailPrefs = {};
  for (const t of TOGGLEABLE_EVENT_TYPES) {
    const v = (raw as Record<string, unknown>)[t];
    if (typeof v === "boolean") out[t] = v;
  }
  return out;
}

export function emailEnabled(type: NotificationEventType, prefs: EmailPrefs): boolean {
  const spec: EventSpec = NOTIFICATION_EVENTS[type];
  if (!spec.emailToggle) return spec.emailDefault;
  return prefs[type] ?? spec.emailDefault;
}

export interface Member {
  userId: string;
  email: string;
  /** Only "admin" counts for company events; other roles get only what names them. */
  role: string;
}

export interface Delivery {
  channel: "email" | "in_app";
  userId: string | null;
  email: string | null;
  platform: boolean;
}

/**
 * Who gets what. Company recipients always get the bell and, when the company keeps the e-mail on, an e-mail;
 * Braxen staff get only the e-mail (they are not company members). One delivery per address and channel.
 */
export function planDeliveries(
  event: Pick<NotificationEvent, "type" | "userIds" | "excludeUserId">,
  members: Member[],
  prefs: EmailPrefs,
  platformEmails: Iterable<string>,
): Delivery[] {
  const spec: EventSpec = NOTIFICATION_EVENTS[event.type];
  const wanted = spec.audience === "members" ? new Set(event.userIds ?? []) : null;
  const recipients = members.filter(
    (m) => (wanted ? wanted.has(m.userId) : m.role === "admin") && m.userId !== event.excludeUserId,
  );
  const sendEmail = emailEnabled(event.type, prefs);

  const out: Delivery[] = [];
  const emails = new Set<string>();
  const users = new Set<string>();
  for (const m of recipients) {
    if (users.has(m.userId)) continue;
    users.add(m.userId);
    out.push({ channel: "in_app", userId: m.userId, email: null, platform: false });
    const email = m.email.trim().toLowerCase();
    if (sendEmail && email && !emails.has(email)) {
      emails.add(email);
      out.push({ channel: "email", userId: m.userId, email, platform: false });
    }
  }
  if (spec.platform) {
    for (const raw of platformEmails) {
      const email = raw.trim().toLowerCase();
      if (!email || emails.has(email)) continue;
      emails.add(email);
      out.push({ channel: "email", userId: null, email, platform: true });
    }
  }
  return out;
}

const SENSITIVE_KEY = /name|summary|mail|phone|telefone|cpf|cnpj|document|token|secret|password|senha|address|endereco|card|iban|pix/i;

/** What the audit trail keeps: primitives only, no personal data (names, contacts, documents) or secrets, short strings, at most 20 keys. */
export function summarizePayload(data: NotificationData | undefined): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (Object.keys(out).length >= 20) break;
    if (SENSITIVE_KEY.test(k) || v === undefined) continue;
    if (typeof v === "string") {
      // Values that look like an e-mail or a phone number are dropped even under an innocent key.
      if (/\S+@\S+\.\S+/.test(v) || /^\+?[\d\s().-]{8,}$/.test(v)) continue;
      out[k] = v.slice(0, 200);
    } else out[k] = v;
  }
  return out;
}

export function formatCents(cents: number | null | undefined, currency = "brl"): string {
  if (cents == null || !Number.isFinite(cents)) return "";
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp_cloud: "WhatsApp",
  telegram: "Telegram",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "Gmail",
  web: "chat do site",
};

export interface NotificationContent {
  title: string;
  body: string;
  /** Path in the panel, from the company's slug. */
  link: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" ? v : null);

/** The notice as the bell and the e-mail show it (pt-BR, talking to "você"). */
export function renderNotification(event: Pick<NotificationEvent, "type" | "data">, orgSlug: string): NotificationContent {
  const d = event.data ?? {};
  const base = `/${orgSlug}`;
  const amount = formatCents(num(d.amountCents), str(d.currency) || "brl");
  switch (event.type) {
    case "sale_created": {
      const item = str(d.itemTitle);
      return {
        title: item ? `Nova venda: ${item}` : "Nova venda",
        body: [amount, str(d.kindLabel)].filter(Boolean).join(" · ") || "Um pagamento foi confirmado.",
        link: `${base}/finances`,
      };
    }
    case "sale_refunded":
      return {
        title: "Venda reembolsada",
        body: amount ? `${amount} devolvidos ao cliente. O acesso que a compra liberou foi removido.` : "O acesso que a compra liberou foi removido.",
        link: `${base}/finances`,
      };
    case "enrollment_created":
      return {
        title: str(d.courseTitle) ? `Novo aluno em ${str(d.courseTitle)}` : "Novo aluno matriculado",
        body: "A matrícula foi liberada e o aluno recebeu o link de acesso.",
        link: `${base}/courses`,
      };
    case "lead_hot":
      return {
        title: "Novo lead interessado",
        body: str(d.summary) || "Um cliente pediu preço ou demonstrou intenção de compra.",
        link: `${base}/leads`,
      };
    case "handoff_requested":
      return {
        title: "Conversa aguardando você",
        body: str(d.contactName) ? `${str(d.contactName)} precisa de atendimento humano.` : "Um cliente precisa de atendimento humano.",
        link: str(d.conversationId) ? `${base}/inbox?c=${str(d.conversationId)}` : `${base}/inbox`,
      };
    case "channel_disconnected": {
      const label = CHANNEL_LABEL[str(d.channel)] ?? "canal";
      return {
        title: `O ${label} foi desconectado`,
        body: `${str(d.reason) || "A credencial venceu ou foi revogada."} Enquanto isso, a IA não responde por esse canal.`,
        link: `${base}/integrations`,
      };
    }
    case "ai_failure":
      return {
        title: "A IA não conseguiu responder uma mensagem",
        body: "A conversa foi enviada para atendimento humano. Responda pelo Inbox.",
        link: str(d.conversationId) ? `${base}/inbox?c=${str(d.conversationId)}` : `${base}/inbox`,
      };
    case "domain_active":
      return {
        title: `Domínio ${str(d.domain) || "próprio"} ativo`,
        body: "Sua loja já abre no seu domínio.",
        link: `${base}/store`,
      };
    case "domain_error":
      return {
        title: `Domínio ${str(d.domain) || "próprio"} com erro`,
        body: "Sua loja não abre mais no seu domínio. Confira os registros de DNS na página da loja.",
        link: `${base}/store`,
      };
    case "plan_payment_failed":
      return {
        title: "O pagamento da sua assinatura falhou",
        body: `${amount ? `Não conseguimos cobrar ${amount}. ` : ""}Atualize a forma de pagamento para não perder o acesso.`,
        link: `${base}/billing`,
      };
    case "plan_canceled":
      return {
        title: "Sua assinatura do Inboxy foi cancelada",
        body: "A IA parou de responder. Assine de novo para voltar a atender.",
        link: `${base}/billing`,
      };
  }
}

/** Notices about something broken or at risk: the e-mail puts the message in a red box. */
export const URGENT_EVENT_TYPES: ReadonlySet<NotificationEventType> = new Set<NotificationEventType>([
  "channel_disconnected",
  "ai_failure",
  "domain_error",
  "plan_payment_failed",
  "plan_canceled",
]);

/** Subject and view data of the e-mail built from a notice (rendered by src/emails/builders.tsx). Braxen staff see which company it is about. */
export function notificationEmailParts(
  event: Pick<NotificationEvent, "type">,
  content: NotificationContent,
  opts: { appUrl: string; orgName: string; platform: boolean },
) {
  const url = `${opts.appUrl.replace(/\/$/, "")}${content.link}`;
  const subject = opts.platform ? `[${opts.orgName}] ${content.title}` : `Inboxy: ${content.title}`;
  return {
    subject,
    props: {
      title: content.title,
      body: content.body,
      url,
      orgName: opts.orgName,
      platform: opts.platform,
      tone: URGENT_EVENT_TYPES.has(event.type) ? ("danger" as const) : ("highlight" as const),
      preferencesUrl: `${opts.appUrl.replace(/\/$/, "")}${content.link.split("/").slice(0, 2).join("/")}/settings`,
    },
  };
}

// --- Delivery at scale: retries, bursts and digests ---

/** E-mail attempts per notice (the first one included) before it stays `failed`. */
export const EMAIL_MAX_ATTEMPTS = 6;

/**
 * Resend errors worth retrying: rate limits, its own outages, network failures (no code). Bad addresses, validation
 * errors and missing configuration are final.
 */
export function isTransientEmailError(code: string | null | undefined): boolean {
  if (!code) return true;
  return ["rate_limit_exceeded", "internal_server_error", "application_error", "concurrent_idempotent_requests"].includes(code);
}

/** Exponential backoff with a cap: 30 s, 1 min, 2 min, 4 min, 8 min, then 15 min. */
export function emailRetryDelayMs(attempt: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attempt - 1), 15 * 60_000);
}

/** E-mails of the same kind a recipient gets per hour from one company; beyond that, one summary at the end of the hour. */
export const EMAIL_BURST_LIMIT = 5;
export const DIGEST_WINDOW_MS = 60 * 60_000;

/**
 * `sentInWindow` = e-mails of this kind already sent (or on the way) to this recipient in the last hour;
 * `heldInBucket` = ones already held back this hour. The first one held back schedules the hour's digest.
 */
export function burstDecision(sentInWindow: number, heldInBucket = 0): { send: boolean; startsDigest: boolean } {
  if (sentInWindow < EMAIL_BURST_LIMIT) return { send: true, startsDigest: false };
  return { send: false, startsDigest: heldInBucket === 0 };
}

/** Start of the hour the event falls in: the digest covers it and goes out when it ends. */
export function digestBucket(at: Date): string {
  return new Date(Math.floor(at.getTime() / DIGEST_WINDOW_MS) * DIGEST_WINDOW_MS).toISOString();
}

const DIGEST_NOUN: Partial<Record<NotificationEventType, [string, string]>> = {
  sale_created: ["venda nova", "vendas novas"],
  sale_refunded: ["reembolso", "reembolsos"],
  enrollment_created: ["aluno novo", "alunos novos"],
  lead_hot: ["lead interessado", "leads interessados"],
  handoff_requested: ["conversa para você", "conversas para você"],
  ai_failure: ["falha da IA", "falhas da IA"],
};

/** The summary e-mail for the notices held back during a burst. */
export function renderDigest(type: NotificationEventType, count: number, orgSlug: string): NotificationContent {
  const [one, many] = DIGEST_NOUN[type] ?? ["aviso", "avisos"];
  const link = renderNotification({ type, data: {} }, orgSlug).link;
  return {
    title: `Mais ${count} ${count === 1 ? one : many} na última hora`,
    body: `Para não lotar sua caixa, juntamos ${count === 1 ? "este aviso" : "estes avisos"} num resumo. Todos estão no sino do Inboxy.`,
    link,
  };
}

/** Notices kept this long once read (unread ones and the audit of failures stay until read or this old twice over). */
export const NOTIFICATION_RETENTION_DAYS = 90;
