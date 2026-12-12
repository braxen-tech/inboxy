import type { VercelDomainConfig, VercelDomainState } from "@/lib/custom-domain";

/**
 * Vercel REST API for project domains (https://vercel.com/docs/rest-api/projects). Needs:
 * - VERCEL_DOMAINS_TOKEN: an access token with access to the team;
 * - VERCEL_DOMAINS_PROJECT_ID: the project that serves the app;
 * - VERCEL_DOMAINS_TEAM_ID: the team that owns it;
 * - VERCEL_DOMAINS_GIT_BRANCH (optional): link new domains to a branch, e.g. "staging" on the staging deploy.
 */
export interface VercelDomainsConfig {
  token: string;
  projectId: string;
  teamId?: string;
  gitBranch?: string;
}

export function vercelDomainsConfig(env: NodeJS.ProcessEnv = process.env): VercelDomainsConfig | null {
  const token = env.VERCEL_DOMAINS_TOKEN?.trim();
  const projectId = env.VERCEL_DOMAINS_PROJECT_ID?.trim();
  if (!token || !projectId) return null;
  return {
    token,
    projectId,
    teamId: env.VERCEL_DOMAINS_TEAM_ID?.trim() || undefined,
    gitBranch: env.VERCEL_DOMAINS_GIT_BRANCH?.trim() || undefined,
  };
}

export class VercelApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class VercelDomainsClient {
  constructor(
    private readonly cfg: VercelDomainsConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown, query: Record<string, string> = {}): Promise<T> {
    const url = new URL(`https://api.vercel.com${path}`);
    if (this.cfg.teamId) url.searchParams.set("teamId", this.cfg.teamId);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await this.fetchImpl(url, {
      method,
      headers: { Authorization: `Bearer ${this.cfg.token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const err = (json.error ?? {}) as { code?: string; message?: string };
      throw new VercelApiError(res.status, err.code ?? `http_${res.status}`, err.message ?? `Vercel API ${res.status}`);
    }
    return json as T;
  }

  private domainPath(domain: string) {
    return `/v9/projects/${encodeURIComponent(this.cfg.projectId)}/domains/${encodeURIComponent(domain)}`;
  }

  /** Attaches the domain to the project. Already attached to this project: returns its current state. */
  async addDomain(domain: string): Promise<VercelDomainState> {
    try {
      return await this.call<VercelDomainState>("POST", `/v10/projects/${encodeURIComponent(this.cfg.projectId)}/domains`, {
        name: domain,
        ...(this.cfg.gitBranch ? { gitBranch: this.cfg.gitBranch } : {}),
      });
    } catch (e) {
      if (e instanceof VercelApiError && e.status === 409) {
        const existing = await this.getDomain(domain).catch(() => null);
        if (existing) return existing;
      }
      throw e;
    }
  }

  getDomain(domain: string): Promise<VercelDomainState> {
    return this.call<VercelDomainState>("GET", this.domainPath(domain));
  }

  /** Re-checks the TXT challenge. A 400 means the record is not there yet: returns the unverified state. */
  async verifyDomain(domain: string): Promise<VercelDomainState> {
    try {
      return await this.call<VercelDomainState>("POST", `${this.domainPath(domain)}/verify`);
    } catch (e) {
      if (e instanceof VercelApiError && e.status === 400) return this.getDomain(domain);
      throw e;
    }
  }

  getConfig(domain: string): Promise<VercelDomainConfig> {
    return this.call<VercelDomainConfig>("GET", `/v6/domains/${encodeURIComponent(domain)}/config`, undefined, {
      projectIdOrName: this.cfg.projectId,
    });
  }

  async removeDomain(domain: string): Promise<void> {
    try {
      await this.call("DELETE", this.domainPath(domain));
    } catch (e) {
      if (e instanceof VercelApiError && e.status === 404) return;
      throw e;
    }
  }
}
