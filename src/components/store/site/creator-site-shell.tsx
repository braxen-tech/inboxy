"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import Script from "next/script";
import { StoreAssistantNudge } from "./store-assistant-nudge";
import { StoreCookieConsent } from "./store-cookie-consent";
import { reopenConsent } from "@/lib/marketing-consent";
import { useRef, type CSSProperties, type ReactNode } from "react";
import { storeThemeToCssVars, TEMPLATE_TRAITS, type StoreTheme } from "@/lib/store-theme";
import { useCreatorMotion } from "./use-creator-motion";
import "./site.css";

const DISPLAY_FONT: Record<StoreTheme["fontFamily"], string> = {
  geist: "var(--font-geist-sans), system-ui, sans-serif",
  bricolage: "var(--font-bricolage), system-ui, sans-serif",
  inter: "var(--font-inter), system-ui, sans-serif",
  poppins: "var(--font-poppins), system-ui, sans-serif",
  playfair: "var(--font-playfair), Georgia, serif",
  mono: "var(--font-geist-mono), ui-monospace, monospace",
};

export interface ShellNavLink {
  href: string;
  label: string;
}

/**
 * Frame of every page of the creator's site: theme variables, grain texture, navigation, footer, scroll motion
 * and the Inboxy chat (when the creator turned it on). Page content comes in as children (server-rendered).
 */
export function CreatorSiteShell({
  theme,
  orgSlug,
  homeHref,
  displayName,
  photoUrl,
  nav,
  cta,
  socialLinks,
  chatWidgetKey,
  assistant = null,
  banner,
  still = false,
  children,
}: {
  theme: StoreTheme;
  orgSlug: string;
  /** The store's home: "/" on its own domain, /s/{slug} otherwise. */
  homeHref?: string;
  displayName: string;
  photoUrl: string | null;
  nav: ShellNavLink[];
  cta?: ShellNavLink;
  socialLinks: { platform: string; url: string }[];
  chatWidgetKey: string | null;
  /** Auto-open settings of the store's AI (editor "IA" tab). */
  assistant?: { autoOpenSeconds: number; sound: boolean; greeting: string } | null;
  banner?: ReactNode;
  /** Editor preview: no scroll motion (content changes on every keystroke and must show at once). */
  still?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("storeSite");
  const tc = useTranslations("storeCookies");
  const ref = useRef<HTMLDivElement>(null);
  useCreatorMotion(ref, theme.template, still);

  const style = {
    ...storeThemeToCssVars(theme),
    "--cs-display": DISPLAY_FONT[theme.fontFamily],
  } as CSSProperties;

  return (
    <div ref={ref} className={`cs cs--${theme.template}${theme.colorScheme === "dark" ? " cs--dark" : ""}`} style={style}>
      {TEMPLATE_TRAITS[theme.template].grain && <div className="cs-grain" aria-hidden />}
      {TEMPLATE_TRAITS[theme.template].aurora && <div className="cs-aurora" aria-hidden />}
      {/* Template backdrop (grid, moving gradient…); hidden unless the template styles it. */}
      <div className="cs-backdrop" aria-hidden />
      {!still && <div className="cs-progress" aria-hidden />}
      {banner}

      <header className="cs-nav">
        <Link href={homeHref ?? `/s/${orgSlug}`} className="cs-nav__brand">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" className="cs-nav__avatar" />
          ) : (
            <span className="cs-nav__avatar cs-nav__avatar--initial">{displayName.slice(0, 1).toUpperCase()}</span>
          )}
          <span>{displayName}</span>
        </Link>
        <nav className="cs-nav__links" aria-label={t("sections")}>
          {nav.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        {cta && (
          <a href={cta.href} className="cs-btn cs-btn--primary cs-btn--sm">
            {cta.label}
          </a>
        )}
      </header>

      <main>{children}</main>

      <footer className="cs-footer">
        <div className="cs-footer__big cs-reveal">{displayName}</div>
        <div className="cs-footer__row">
          <div className="cs-footer__social">
            {socialLinks.map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noreferrer" data-track-social={s.platform}>
                {s.platform}
              </a>
            ))}
          </div>
          <div className="cs-footer__meta">
            {!still && (
              <a href="#" className="cs-footer__top" data-scroll-top>
                {t("backToTop")}
              </a>
            )}
            <Link href={`/portal/${orgSlug}/login`}>{t("studentArea")}</Link>
            {!still && (
              <button type="button" className="cs-footer__cookies" onClick={reopenConsent}>
                {tc("manage")}
              </button>
            )}
            <a href="https://inboxy.braxentech.com/creators" target="_blank" rel="noreferrer">
              {t("madeWith")}
            </a>
          </div>
        </div>
      </footer>

      <StoreCookieConsent disabled={still} />

      {chatWidgetKey && (
        <Script src="/widget.js" data-key={chatWidgetKey} strategy="lazyOnload" />
      )}
      {chatWidgetKey && assistant && assistant.autoOpenSeconds > 0 && (
        <StoreAssistantNudge orgSlug={orgSlug} {...assistant} />
      )}
    </div>
  );
}
