import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_KEY,
  isConsent,
  onConsentChange,
  readConsent,
  reopenConsent,
  trackConversion,
  writeConsent,
} from "@/lib/marketing-consent";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("marketing consent", () => {
  beforeEach(() => {
    const win = new EventTarget() as EventTarget & { fbq?: (...a: unknown[]) => void };
    vi.stubGlobal("window", win);
    vi.stubGlobal("localStorage", memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts with no choice: nothing may load", () => {
    expect(readConsent()).toBeNull();
  });

  it("ignores anything but granted/denied in storage", () => {
    localStorage.setItem(CONSENT_KEY, "yes");
    expect(readConsent()).toBeNull();
    expect(isConsent("granted")).toBe(true);
    expect(isConsent(null)).toBe(false);
  });

  it("saves the choice and tells the page", () => {
    const seen: unknown[] = [];
    const off = onConsentChange((c) => seen.push(c));
    writeConsent("granted");
    expect(readConsent()).toBe("granted");
    writeConsent("denied");
    expect(readConsent()).toBe("denied");
    reopenConsent();
    off();
    writeConsent("granted");
    expect(seen).toEqual(["granted", "denied", null]);
  });

  it("survives a storage that throws (private mode)", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const seen: unknown[] = [];
    onConsentChange((c) => seen.push(c));
    expect(() => writeConsent("granted")).not.toThrow();
    expect(readConsent()).toBeNull();
    expect(seen).toEqual(["granted"]);
  });

  it("sends conversions to Meta only after consent", () => {
    const fbq = vi.fn();
    (window as unknown as { fbq: typeof fbq }).fbq = fbq;
    trackConversion("Lead");
    expect(fbq).not.toHaveBeenCalled();
    writeConsent("granted");
    trackConversion("Lead", { content_name: "pro" });
    expect(fbq).toHaveBeenCalledWith("track", "Lead", { content_name: "pro" });
  });
});
