/**
 * The company's audience (pure): everyone who bought something or left their e-mail on its page, one row per
 * e-mail. Used by the Clientes screen and to pick who receives an e-mail.
 */

export type PersonStatus = "active" | "pending" | "canceled" | "refunded";

export interface PurchaseFact {
  email: string | null;
  name: string | null;
  kind: "product" | "course";
  /** Product or course id. */
  itemId: string;
  priceBrl: number;
  status: string;
  at: string;
}

export interface SubscriberFact {
  email: string;
  name: string | null;
  at: string;
}

export interface Person {
  email: string;
  name: string | null;
  isCustomer: boolean;
  isSubscriber: boolean;
  unsubscribed: boolean;
  products: number;
  courses: number;
  /** Paid items only (active purchases). */
  totalBrl: number;
  /** Status of the latest purchase; null for subscribers who never bought. */
  status: PersonStatus | null;
  firstAt: string;
  lastAt: string;
  /** "product:<id>" / "course:<id>" of everything bought (active), to target buyers of an item. */
  items: string[];
}

const STATUSES: PersonStatus[] = ["active", "pending", "canceled", "refunded"];

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function mergePeople(purchases: PurchaseFact[], subscribers: SubscriberFact[], unsubscribed: Iterable<string>): Person[] {
  const out = new Map<string, Person>();
  const blocked = new Set([...unsubscribed].map(normalizeEmail));
  const get = (email: string, name: string | null, at: string) => {
    const key = normalizeEmail(email);
    let p = out.get(key);
    if (!p) {
      p = {
        email: key,
        name: name?.trim() || null,
        isCustomer: false,
        isSubscriber: false,
        unsubscribed: blocked.has(key),
        products: 0,
        courses: 0,
        totalBrl: 0,
        status: null,
        firstAt: at,
        lastAt: at,
        items: [],
      };
      out.set(key, p);
    }
    if (!p.name && name?.trim()) p.name = name.trim();
    if (at < p.firstAt) p.firstAt = at;
    return p;
  };

  // Oldest first, so the latest purchase sets the status.
  for (const f of [...purchases].sort((a, b) => a.at.localeCompare(b.at))) {
    if (!f.email) continue;
    const p = get(f.email, f.name, f.at);
    p.isCustomer = true;
    if (f.kind === "product") p.products++;
    else p.courses++;
    const status = (STATUSES as string[]).includes(f.status) ? (f.status as PersonStatus) : "active";
    if (status === "active") {
      p.totalBrl = Math.round((p.totalBrl + (f.priceBrl || 0)) * 100) / 100;
      const ref = `${f.kind}:${f.itemId}`;
      if (!p.items.includes(ref)) p.items.push(ref);
    }
    if (f.at >= p.lastAt || p.status === null) {
      p.lastAt = f.at > p.lastAt ? f.at : p.lastAt;
      p.status = status;
    }
  }
  for (const s of subscribers) {
    const p = get(s.email, s.name, s.at);
    p.isSubscriber = true;
    if (s.at > p.lastAt) p.lastAt = s.at;
  }
  return [...out.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Who an e-mail goes to: everyone, buyers, people who only subscribed, or buyers of one product/course. */
export type Audience = "all" | "customers" | "subscribers" | `product:${string}` | `course:${string}`;

export function isAudience(value: unknown): value is Audience {
  return (
    typeof value === "string" &&
    (["all", "customers", "subscribers"].includes(value) || /^(product|course):[0-9a-f-]{36}$/i.test(value))
  );
}

/** Recipients of an audience. People who unsubscribed never receive e-mails. */
export function audienceRecipients(people: Person[], audience: Audience): Person[] {
  return people.filter((p) => {
    if (p.unsubscribed) return false;
    if (audience === "all") return true;
    if (audience === "customers") return p.isCustomer && p.status !== "refunded";
    if (audience === "subscribers") return p.isSubscriber && !p.isCustomer;
    return p.items.includes(audience);
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Inline formatting of one escaped line: **bold** and links. */
function inline(line: string): string {
  return escapeHtml(line)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" style="color:#4f46e5">$1</a>');
}

/**
 * Plain text the creator writes → the e-mail body: blank line = new paragraph, **bold**, links clickable,
 * {nome} = the recipient's first name. The text never becomes raw HTML.
 */
export function textToEmailHtml(text: string, firstName: string | null): string {
  const name = firstName?.trim() || "";
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const withName = name
        ? p.replace(/\{nome\}/gi, name)
        : p.replace(/[ \t]*,?[ \t]*\{nome\}/gi, "");
      return `<p style="margin:0 0 16px;line-height:1.6">${withName.split("\n").map(inline).join("<br>")}</p>`;
    });
  return paragraphs.join("");
}

/** One piece of a line of a campaign: plain text, **bold** or a link. */
export type EmailInline = { type: "text"; value: string } | { type: "bold"; value: string } | { type: "link"; href: string; label: string };
/** A paragraph = lines = pieces. */
export type EmailBlock = EmailInline[][];

function parseInline(line: string): EmailInline[] {
  const out: EmailInline[] = [];
  const re = /\*\*(.+?)\*\*|(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g;
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > last) out.push({ type: "text", value: line.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: "bold", value: m[1] });
    else out.push({ type: "link", href: m[2]!, label: m[2]! });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ type: "text", value: line.slice(last) });
  return out;
}

/** Same rules as textToEmailHtml (blank line = paragraph, **bold**, links, {nome}), as data the e-mail template renders. */
export function parseBroadcastText(text: string, firstName: string | null): EmailBlock[] {
  const name = firstName?.trim() || "";
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const withName = name ? p.replace(/\{nome\}/gi, name) : p.replace(/[ \t]*,?[ \t]*\{nome\}/gi, "");
      return withName.split("\n").map(parseInline);
    });
}

/** Full e-mail: the body in a simple, readable layout, signed by the company, with the unsubscribe link. */
export function wrapAudienceEmail(input: { bodyHtml: string; companyName: string; unsubscribeUrl: string; unsubscribeLabel: string; footer: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#f6f6f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<div style="max-width:560px;margin:0 auto;padding:32px 16px">
<div style="background:#fff;border-radius:12px;padding:32px;font-size:15px">${input.bodyHtml}</div>
<p style="text-align:center;color:#71717a;font-size:12px;line-height:1.6;margin:16px 0 0">${escapeHtml(input.footer)}<br>
<a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#71717a">${escapeHtml(input.unsubscribeLabel)}</a></p>
</div></body></html>`;
}

export function firstName(name: string | null): string | null {
  return name?.trim().split(/\s+/)[0] ?? null;
}

/** A product or course highlighted in an e-mail, with its buy button. */
export interface FeaturedItem {
  title: string;
  priceBrl: number | null;
  imageUrl: string | null;
  url: string;
  cta: string;
  priceLabel: string | null;
}

export function featuredItemHtml(item: FeaturedItem): string {
  const img = item.imageUrl
    ? `<img src="${escapeHtml(item.imageUrl)}" alt="" width="496" style="display:block;width:100%;max-width:496px;height:auto;border-radius:8px;margin:0 0 16px">`
    : "";
  const price = item.priceLabel ? `<p style="margin:0 0 16px;color:#52525b;font-size:15px">${escapeHtml(item.priceLabel)}</p>` : "";
  return `<div style="border:1px solid #e4e4e7;border-radius:12px;padding:20px;margin:8px 0 16px">${img}
<p style="margin:0 0 4px;font-weight:700;font-size:17px">${escapeHtml(item.title)}</p>${price}
<a href="${escapeHtml(item.url)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escapeHtml(item.cta)}</a></div>`;
}

/** When a campaign may be scheduled: at least 5 minutes ahead, at most a year. Returns an error key or null. */
export function scheduleError(at: Date, now: Date = new Date()): "scheduleInPast" | "scheduleTooFar" | null {
  if (Number.isNaN(at.getTime()) || at.getTime() < now.getTime() + 5 * 60_000) return "scheduleInPast";
  if (at.getTime() > now.getTime() + 366 * 86_400_000) return "scheduleTooFar";
  return null;
}
