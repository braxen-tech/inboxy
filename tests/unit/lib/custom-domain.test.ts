import { describe, expect, it } from "vitest";
import {
  dnsRecordsFor,
  domainStatusFrom,
  hostLabel,
  isPlatformHost,
  normalizeDomain,
  platformStoreRedirect,
  requestHost,
  routeCustomHost,
  storeBasePath,
  storePublicUrl,
} from "@/lib/custom-domain";

describe("normalizeDomain", () => {
  it("cleans what people paste", () => {
    expect(normalizeDomain(" https://Loja.MinhaMarca.com.br/produtos?x=1 ")).toEqual({ ok: true, domain: "loja.minhamarca.com.br" });
    expect(normalizeDomain("www.marca.com:443")).toEqual({ ok: true, domain: "www.marca.com" });
    expect(normalizeDomain("marca.com.")).toEqual({ ok: true, domain: "marca.com" });
  });

  it("rejects empty, invalid and reserved hosts", () => {
    expect(normalizeDomain("  ")).toEqual({ ok: false, error: "empty" });
    expect(normalizeDomain("localhost")).toEqual({ ok: false, error: "invalid" });
    expect(normalizeDomain("192.168.0.1")).toEqual({ ok: false, error: "invalid" });
    expect(normalizeDomain("-bad-.com")).toEqual({ ok: false, error: "invalid" });
    expect(normalizeDomain("a@b.com")).toEqual({ ok: false, error: "invalid" });
    expect(normalizeDomain("loja.inboxy.braxentech.com")).toEqual({ ok: false, error: "reserved" });
    expect(normalizeDomain("meu-app.vercel.app")).toEqual({ ok: false, error: "reserved" });
  });
});

describe("hosts", () => {
  it("reads the host header without port", () => {
    expect(requestHost("Loja.Marca.com:443")).toBe("loja.marca.com");
    expect(requestHost(null)).toBe("");
  });

  it("knows the platform's own hosts", () => {
    const app = "https://inboxy.braxentech.com";
    expect(isPlatformHost("inboxy.braxentech.com", app)).toBe(true);
    expect(isPlatformHost("staging.inboxy.braxentech.com", app)).toBe(true);
    expect(isPlatformHost("inboxy-git-x.vercel.app", app)).toBe(true);
    expect(isPlatformHost("localhost", app)).toBe(true);
    expect(isPlatformHost("app.example.com", "https://example.com")).toBe(true);
    expect(isPlatformHost("loja.marca.com.br", app)).toBe(false);
  });
});

describe("routeCustomHost", () => {
  it("serves the store from the root", () => {
    expect(routeCustomHost("/", "tfar")).toEqual({ kind: "rewrite", path: "/s/tfar" });
    expect(routeCustomHost("/p/123", "tfar")).toEqual({ kind: "rewrite", path: "/s/tfar/p/123" });
    expect(routeCustomHost("/obrigado", "tfar")).toEqual({ kind: "rewrite", path: "/s/tfar/obrigado" });
    expect(routeCustomHost("/robots.txt", "tfar")).toEqual({ kind: "rewrite", path: "/s/tfar/robots.txt" });
    expect(routeCustomHost("/sitemap.xml", "tfar")).toEqual({ kind: "rewrite", path: "/s/tfar/sitemap.xml" });
  });

  it("redirects old platform paths to clean ones, but not form posts", () => {
    expect(routeCustomHost("/s/tfar", "tfar")).toEqual({ kind: "redirect", path: "/" });
    expect(routeCustomHost("/s/tfar/c/9", "tfar")).toEqual({ kind: "redirect", path: "/c/9" });
    expect(routeCustomHost("/s/tfar/p/1", "tfar", "POST")).toEqual({ kind: "pass" });
    expect(routeCustomHost("/s/other", "tfar")).toEqual({ kind: "redirect", path: "/" });
  });

  it("passes assets and APIs, sends app areas to the platform", () => {
    expect(routeCustomHost("/_next/static/a.js", "tfar")).toEqual({ kind: "pass" });
    expect(routeCustomHost("/api/store/track", "tfar")).toEqual({ kind: "pass" });
    expect(routeCustomHost("/logo.png", "tfar")).toEqual({ kind: "pass" });
    expect(routeCustomHost("/portal/tfar/login", "tfar")).toEqual({ kind: "platform", path: "/portal/tfar/login" });
    expect(routeCustomHost("/login", "tfar")).toEqual({ kind: "platform", path: "/login" });
  });
});

describe("platformStoreRedirect", () => {
  it("moves store pages to the company's domain, except the editor preview and posts", () => {
    expect(platformStoreRedirect("/s/tfar", "tfar")).toBe("/");
    expect(platformStoreRedirect("/s/tfar/p/1", "tfar")).toBe("/p/1");
    expect(platformStoreRedirect("/s/tfar/preview", "tfar")).toBeNull();
    expect(platformStoreRedirect("/s/tfar/p/1", "tfar", "POST")).toBeNull();
    expect(platformStoreRedirect("/s/tfarx", "tfar")).toBeNull();
  });
});

describe("store URLs", () => {
  it("builds links for each address", () => {
    expect(storeBasePath("tfar", null)).toBe("/s/tfar");
    expect(storeBasePath("tfar", "loja.marca.com")).toBe("");
    expect(storePublicUrl("tfar", null, "https://inboxy.braxentech.com/", "/p/1")).toBe("https://inboxy.braxentech.com/s/tfar/p/1");
    expect(storePublicUrl("tfar", "loja.marca.com", "https://inboxy.braxentech.com")).toBe("https://loja.marca.com");
    expect(storePublicUrl("tfar", "loja.marca.com", "https://x", "c/2")).toBe("https://loja.marca.com/c/2");
  });
});

describe("DNS records", () => {
  it("names hosts relative to the apex", () => {
    expect(hostLabel("marca.com.br", "marca.com.br")).toBe("@");
    expect(hostLabel("loja.marca.com.br", "marca.com.br")).toBe("loja");
    expect(hostLabel("_vercel.marca.com.br", "marca.com.br")).toBe("_vercel");
  });

  it("asks for an A record on a root domain and a CNAME on a subdomain, plus Vercel's TXT", () => {
    expect(
      dnsRecordsFor(
        { name: "marca.com.br", apexName: "marca.com.br", verified: false, verification: [{ type: "TXT", domain: "_vercel.marca.com.br", value: "vc-domain-verify=x" }] },
        { misconfigured: true, recommendedIPv4: [{ rank: 2, value: ["1.1.1.1"] }, { rank: 1, value: ["76.76.21.21"] }] },
      ),
    ).toEqual([
      { type: "A", name: "@", value: "76.76.21.21" },
      { type: "TXT", name: "_vercel", value: "vc-domain-verify=x" },
    ]);
    expect(
      dnsRecordsFor(
        { name: "loja.marca.com", apexName: "marca.com", verified: true },
        { misconfigured: true, recommendedCNAME: [{ rank: 1, value: "abc.vercel-dns-017.com." }] },
      ),
    ).toEqual([{ type: "CNAME", name: "loja", value: "abc.vercel-dns-017.com" }]);
    expect(dnsRecordsFor({ name: "loja.marca.com", apexName: "marca.com", verified: true }, null)).toEqual([
      { type: "CNAME", name: "loja", value: "cname.vercel-dns.com" },
    ]);
  });

  it("is active only when verified and pointing here", () => {
    const state = { name: "loja.marca.com", apexName: "marca.com", verified: true };
    expect(domainStatusFrom(state, { misconfigured: false })).toBe("active");
    expect(domainStatusFrom(state, { misconfigured: true })).toBe("pending");
    expect(domainStatusFrom({ ...state, verified: false }, { misconfigured: false })).toBe("pending");
    expect(domainStatusFrom(state, null)).toBe("pending");
  });
});
