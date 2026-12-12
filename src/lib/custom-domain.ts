/**
 * Custom domains for creator stores: a company points its own domain (loja.suamarca.com.br) at its store.
 * Pure rules only; the Vercel calls live in src/infrastructure/adapters/vercel/ and the flow in
 * src/application/services/custom-domains.ts.
 */

export type DomainStatus = "pending" | "active" | "error";

/** Hosts that can never be a customer's domain (ours, Vercel's, local). */
const BLOCKED_SUFFIXES = ["braxentech.com", "inboxy.com.br", "vercel.app", "vercel.com", "localhost"];

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

export type NormalizeResult = { ok: true; domain: string } | { ok: false; error: "empty" | "invalid" | "reserved" };

/**
 * Accepts what people paste ("https://Loja.MinhaMarca.com.br/", "www.x.com:443") and returns the bare host,
 * lowercase, without scheme, path, port or trailing dot. Rejects IPs, single labels and our own domains.
 */
export function normalizeDomain(input: string): NormalizeResult {
  let raw = input.trim().toLowerCase();
  if (!raw) return { ok: false, error: "empty" };
  raw = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  raw = raw.split(/[/?#]/)[0]!;
  raw = raw.replace(/:\d+$/, "").replace(/\.$/, "");
  if (raw.includes("@") || raw.length > 253) return { ok: false, error: "invalid" };
  const labels = raw.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return { ok: false, error: "invalid" };
  if (/^\d+$/.test(labels[labels.length - 1]!)) return { ok: false, error: "invalid" };
  if (BLOCKED_SUFFIXES.some((s) => raw === s || raw.endsWith(`.${s}`))) return { ok: false, error: "reserved" };
  return { ok: true, domain: raw };
}

/** Host from the request headers, lowercase and without the port. */
export function requestHost(hostHeader: string | null | undefined): string {
  return (hostHeader ?? "").split(",")[0]!.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

/**
 * True for the hosts the app itself answers on (the app URL and its subdomains, Vercel previews, local).
 * Only an optimization: anything else is looked up, and an unknown host falls through to the normal app.
 */
export function isPlatformHost(host: string, appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL): boolean {
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".vercel.app")) return true;
  if (BLOCKED_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return true;
  let appHost = "";
  try {
    appHost = appUrl ? new URL(appUrl).hostname.toLowerCase() : "";
  } catch {
    appHost = "";
  }
  return !!appHost && (host === appHost || host.endsWith(`.${appHost}`));
}

export type CustomHostRoute =
  | { kind: "rewrite"; path: string }
  | { kind: "redirect"; path: string }
  | { kind: "platform"; path: string }
  | { kind: "pass" };

/** Served as-is on a custom domain: assets, APIs and analytics. */
const PASS_PREFIXES = ["/_next/", "/api/", "/ingest", "/.well-known/", "/widget"];
/** App areas that only exist on the platform domain (sessions and cookies live there). */
const PLATFORM_PREFIXES = ["/portal/", "/login", "/signup", "/checkout/", "/auth/", "/onboarding", "/admin", "/editor/"];

/**
 * What a request on a store's own domain becomes. The store lives at /s/{slug}; on its domain it is served
 * from the root, so "/" → /s/{slug}, "/p/123" → /s/{slug}/p/123. Old /s/{slug}/... links redirect to the
 * clean path (GET only: server actions post to the page they were rendered on).
 */
export function routeCustomHost(pathname: string, slug: string, method = "GET"): CustomHostRoute {
  if (PASS_PREFIXES.some((p) => pathname === p.replace(/\/$/, "") || pathname.startsWith(p))) return { kind: "pass" };
  if (PLATFORM_PREFIXES.some((p) => pathname === p.replace(/\/$/, "") || pathname.startsWith(p))) {
    return { kind: "platform", path: pathname };
  }
  const own = `/s/${slug}`;
  if (pathname === own || pathname.startsWith(`${own}/`)) {
    if (method !== "GET" && method !== "HEAD") return { kind: "pass" };
    return { kind: "redirect", path: pathname.slice(own.length) || "/" };
  }
  // Another store's path must not be served under this company's domain.
  if (pathname.startsWith("/s/")) return { kind: "redirect", path: "/" };
  // Files from /public (images, icons) keep their path.
  if (/\.[a-z0-9]{2,5}$/i.test(pathname) && pathname !== "/robots.txt" && pathname !== "/sitemap.xml") {
    return { kind: "pass" };
  }
  return { kind: "rewrite", path: pathname === "/" ? own : `${own}${pathname}` };
}

/**
 * On the platform domain, a store that has its own active domain redirects there, so search engines index one
 * address. The editor preview and form posts stay where they are.
 */
export function platformStoreRedirect(pathname: string, slug: string, method = "GET"): string | null {
  if (method !== "GET" && method !== "HEAD") return null;
  const own = `/s/${slug}`;
  if (pathname !== own && !pathname.startsWith(`${own}/`)) return null;
  const rest = pathname.slice(own.length) || "/";
  if (rest === "/preview" || rest.startsWith("/preview/")) return null;
  return rest;
}

/** Base path for links inside the store: "" on its own domain, /s/{slug} on the platform. */
export function storeBasePath(slug: string, activeDomain: string | null | undefined): string {
  return activeDomain ? "" : `/s/${slug}`;
}

/** Absolute public address of a store page. */
export function storePublicUrl(slug: string, activeDomain: string | null | undefined, appUrl: string, path = ""): string {
  const suffix = path && path !== "/" ? (path.startsWith("/") ? path : `/${path}`) : "";
  if (activeDomain) return `https://${activeDomain}${suffix}`;
  return `${appUrl.replace(/\/+$/, "")}/s/${slug}${suffix}`;
}

export interface DnsRecord {
  type: "A" | "CNAME" | "TXT";
  /** What goes in the "name"/"host" field at the DNS provider. "@" means the domain itself. */
  name: string;
  value: string;
}

export interface VercelDomainState {
  name: string;
  apexName: string;
  verified: boolean;
  verification?: { type: string; domain: string; value: string; reason?: string }[];
}

export interface VercelDomainConfig {
  misconfigured: boolean;
  recommendedIPv4?: { rank: number; value: string[] }[];
  recommendedCNAME?: { rank: number; value: string }[];
}

const DEFAULT_IPV4 = "76.76.21.21";
const DEFAULT_CNAME = "cname.vercel-dns.com";

/** The "name" field for a host under its apex: loja.marca.com.br under marca.com.br → "loja". */
export function hostLabel(domain: string, apexName: string): string {
  if (domain === apexName) return "@";
  return domain.endsWith(`.${apexName}`) ? domain.slice(0, -(apexName.length + 1)) : domain;
}

/**
 * The records the company adds at its DNS provider: A for a root domain, CNAME for a subdomain, plus the TXT
 * Vercel asks for when the domain was used elsewhere. Values come from Vercel when it gives them.
 */
export function dnsRecordsFor(state: VercelDomainState, config: VercelDomainConfig | null): DnsRecord[] {
  const records: DnsRecord[] = [];
  const isApex = state.name === state.apexName;
  if (isApex) {
    const ip = [...(config?.recommendedIPv4 ?? [])].sort((a, b) => a.rank - b.rank)[0]?.value?.[0] ?? DEFAULT_IPV4;
    records.push({ type: "A", name: "@", value: ip });
  } else {
    const cname = [...(config?.recommendedCNAME ?? [])].sort((a, b) => a.rank - b.rank)[0]?.value ?? DEFAULT_CNAME;
    records.push({ type: "CNAME", name: hostLabel(state.name, state.apexName), value: cname.replace(/\.$/, "") });
  }
  for (const v of state.verification ?? []) {
    if (v.type.toUpperCase() !== "TXT") continue;
    records.push({ type: "TXT", name: hostLabel(v.domain, state.apexName), value: v.value });
  }
  return records;
}

/** Active only when Vercel owns it for this project and the DNS points here (so HTTPS can be issued). */
export function domainStatusFrom(state: VercelDomainState, config: VercelDomainConfig | null): DomainStatus {
  return state.verified && config !== null && !config.misconfigured ? "active" : "pending";
}
