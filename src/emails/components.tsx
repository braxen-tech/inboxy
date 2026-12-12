import * as React from "react";
import { Body, Button, Container, Head, Hr, Html, Link, Preview, Section, Text } from "react-email";
import { BRAND_NAME, FONTS_CSS_URL, MAKER_NAME, appUrl, color, font, postalAddress, type EmailLocale } from "./theme";

const FOOTER = {
  pt: {
    sentBy: "Enviado pelo Inboxy, um serviço da",
    preferences: "Preferências de e-mail",
    unsubscribe: "Não quero mais receber estes e-mails",
    help: "Precisa de ajuda? É só responder este e-mail.",
    via: "Enviado com Inboxy",
  },
  en: {
    sentBy: "Sent by Inboxy, a service by",
    preferences: "E-mail preferences",
    unsubscribe: "Unsubscribe from these e-mails",
    help: "Need help? Just reply to this e-mail.",
    via: "Sent with Inboxy",
  },
} as const;

export interface EmailLayoutProps {
  /** Inbox preview line (hidden in the body). */
  preview: string;
  locale?: EmailLocale;
  /** Company name when the e-mail speaks for a company (campaigns); the header then shows it instead of the brand. */
  senderName?: string | null;
  /** Link to the page where the person chooses which e-mails they get. */
  preferencesUrl?: string | null;
  /** Campaigns: one-click unsubscribe link, shown in place of preferences. */
  unsubscribeUrl?: string | null;
  /** Free line above the legal footer (e.g. "Você recebe este aviso como administrador de X"). */
  footerNote?: string | null;
  children: React.ReactNode;
}

/** The mark from the site's nav: a rounded square with a speech-bubble corner. */
function LogoMark() {
  return (
    <span
      style={{
        display: "inline-block",
        width: 30,
        height: 30,
        lineHeight: "30px",
        textAlign: "center",
        borderRadius: "10px 10px 10px 3px",
        backgroundColor: color.yellow,
        color: color.ink,
        fontFamily: font.display,
        fontWeight: 800,
        fontSize: 18,
        verticalAlign: "middle",
      }}
    >
      i
    </span>
  );
}

/** Shared frame of every Inboxy e-mail: blue header with the brand, white card, legal footer. */
export function EmailLayout({ preview, locale = "pt", senderName, preferencesUrl, unsubscribeUrl, footerNote, children }: EmailLayoutProps) {
  const f = FOOTER[locale];
  const address = postalAddress();
  const headerName = senderName?.trim() || BRAND_NAME;
  return (
    <Html lang={locale === "pt" ? "pt-BR" : "en"} dir="ltr">
      <Head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
        <style>{`@import url('${FONTS_CSS_URL}');`}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, padding: 0, backgroundColor: color.paper, fontFamily: font.text, color: color.ink }}>
        <Container style={{ width: "100%", maxWidth: 560, margin: "0 auto", padding: "28px 12px 40px" }}>
          {/* Header */}
          <Section style={{ backgroundColor: color.blue, borderRadius: "16px 16px 0 0", padding: "20px 28px" }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%" }}>
              <tbody>
                <tr>
                  <td style={{ verticalAlign: "middle" }}>
                    {senderName ? null : <LogoMark />}
                    <span
                      style={{
                        fontFamily: font.display,
                        fontWeight: 800,
                        fontSize: 24,
                        letterSpacing: "-0.04em",
                        color: color.onBlue,
                        marginLeft: senderName ? 0 : 8,
                        verticalAlign: "middle",
                      }}
                    >
                      {headerName}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </Section>
          <Section style={{ height: 4, lineHeight: "4px", fontSize: 0, backgroundColor: color.yellow }}>&nbsp;</Section>

          {/* Card */}
          <Section
            style={{
              backgroundColor: color.surface,
              border: `1px solid ${color.line}`,
              borderTop: "none",
              borderRadius: "0 0 16px 16px",
              padding: "32px 28px 28px",
            }}
          >
            {children}
          </Section>

          {/* Footer */}
          <Section style={{ padding: "20px 8px 0" }}>
            {footerNote ? (
              <Text style={{ ...footerText, margin: "0 0 10px" }}>{footerNote}</Text>
            ) : null}
            {unsubscribeUrl ? (
              <Text style={{ ...footerText, margin: "0 0 10px" }}>
                <Link href={unsubscribeUrl} style={footerLink}>
                  {f.unsubscribe}
                </Link>
              </Text>
            ) : preferencesUrl ? (
              <Text style={{ ...footerText, margin: "0 0 10px" }}>
                <Link href={preferencesUrl} style={footerLink}>
                  {f.preferences}
                </Link>
              </Text>
            ) : null}
            <Hr style={{ border: "none", borderTop: `1px solid ${color.line}`, margin: "12px 0" }} />
            <Text style={{ ...footerText, margin: "0 0 4px" }}>
              {senderName ? (
                <>
                  {f.via} · <Link href={appUrl()} style={footerLink}>{BRAND_NAME}</Link>
                </>
              ) : (
                <>
                  {f.sentBy} {MAKER_NAME}.
                </>
              )}
            </Text>
            {address ? <Text style={{ ...footerText, margin: "0 0 4px" }}>{address}</Text> : null}
            {senderName ? null : <Text style={{ ...footerText, margin: 0 }}>{f.help}</Text>}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const footerText: React.CSSProperties = { fontSize: 12, lineHeight: "18px", color: color.inkMuted, fontFamily: font.text };
const footerLink: React.CSSProperties = { color: color.inkMuted, textDecoration: "underline" };

/** Big title in the brand typeface. Wrap one keyword in <Highlight> for the yellow marker. */
export function Title({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        margin: "0 0 16px",
        fontFamily: font.display,
        fontWeight: 800,
        fontSize: 28,
        lineHeight: "32px",
        letterSpacing: "-0.03em",
        color: color.ink,
      }}
    >
      {children}
    </Text>
  );
}

/** The yellow marker on the keyword of a title ("one thing per screen"). */
export function Highlight({ children }: { children: React.ReactNode }) {
  return <span style={{ backgroundColor: color.yellow, color: color.ink, padding: "0 4px", borderRadius: 4 }}>{children}</span>;
}

export function Paragraph({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <Text style={{ margin: "0 0 16px", fontSize: 16, lineHeight: "26px", color: muted ? color.inkMuted : color.ink, fontFamily: font.text }}>
      {children}
    </Text>
  );
}

export function Strong({ children }: { children: React.ReactNode }) {
  return <strong style={{ fontWeight: 600 }}>{children}</strong>;
}

/** Primary call to action: yellow, ink text, hard "sticker" shadow like the site. `tone="blue"` for a secondary action. */
export function CtaButton({ href, children, tone = "yellow" }: { href: string; children: React.ReactNode; tone?: "yellow" | "blue" }) {
  const yellow = tone === "yellow";
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Button
        href={href}
        style={{
          backgroundColor: yellow ? color.yellow : color.blue,
          color: yellow ? color.ink : color.onBlue,
          fontFamily: font.text,
          fontWeight: 600,
          fontSize: 16,
          lineHeight: "20px",
          textDecoration: "none",
          display: "inline-block",
          padding: "14px 26px",
          borderRadius: 999,
          border: `2px solid ${color.ink}`,
          boxShadow: `3px 3px 0 ${color.ink}`,
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

/** Small line under a button with the raw link, for clients that block buttons. */
export function FallbackLink({ href, label }: { href: string; label: string }) {
  return (
    <Text style={{ margin: "0 0 16px", fontSize: 12, lineHeight: "18px", color: color.inkMuted, wordBreak: "break-all" }}>
      {label}{" "}
      <Link href={href} style={{ color: color.blueText }}>
        {href}
      </Link>
    </Text>
  );
}

const CALLOUT_TONES = {
  highlight: { bg: color.yellowTint, border: color.yellow },
  info: { bg: color.blueTint, border: color.blue },
  danger: { bg: color.coralTint, border: color.coral },
} as const;

/** Highlighted box for what the reader must not miss (a deadline, a failure, a warning). */
export function Callout({ tone = "highlight", title, children }: { tone?: keyof typeof CALLOUT_TONES; title?: string; children: React.ReactNode }) {
  const t = CALLOUT_TONES[tone];
  return (
    <Section style={{ backgroundColor: t.bg, border: `2px solid ${t.border}`, borderRadius: 12, padding: "14px 18px", margin: "0 0 20px" }}>
      {title ? (
        <Text style={{ margin: "0 0 4px", fontFamily: font.display, fontWeight: 800, fontSize: 16, lineHeight: "22px", color: color.ink }}>{title}</Text>
      ) : null}
      <Text style={{ margin: 0, fontSize: 15, lineHeight: "23px", color: color.ink }}>{children}</Text>
    </Section>
  );
}

/** Label/value rows in a bordered card (order details, who/what/when). */
export function InfoCard({ title, rows }: { title?: string; rows: { label: string; value: React.ReactNode }[] }) {
  return (
    <Section style={{ backgroundColor: color.paper, border: `1px solid ${color.line}`, borderRadius: 12, padding: "16px 18px", margin: "0 0 20px" }}>
      {title ? (
        <Text style={{ margin: "0 0 8px", fontFamily: font.display, fontWeight: 800, fontSize: 16, color: color.ink }}>{title}</Text>
      ) : null}
      {rows.map((r, i) => (
        <table key={i} role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", borderTop: i === 0 ? "none" : `1px solid ${color.line}` }}>
          <tbody>
            <tr>
              <td style={{ padding: "8px 0", width: "34%", fontSize: 13, color: color.inkMuted, verticalAlign: "top" }}>{r.label}</td>
              <td style={{ padding: "8px 0", fontSize: 15, color: color.ink, verticalAlign: "top", fontFamily: font.text }}>{r.value}</td>
            </tr>
          </tbody>
        </table>
      ))}
    </Section>
  );
}

/** Numbered steps (welcome e-mails). */
export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <Section style={{ margin: "0 0 20px" }}>
      {items.map((item, i) => (
        <table key={i} role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", margin: "0 0 10px" }}>
          <tbody>
            <tr>
              <td style={{ width: 36, verticalAlign: "top" }}>
                <span
                  style={{
                    display: "inline-block",
                    width: 28,
                    height: 28,
                    lineHeight: "28px",
                    textAlign: "center",
                    borderRadius: 999,
                    backgroundColor: color.blue,
                    color: color.onBlue,
                    fontFamily: font.display,
                    fontWeight: 800,
                    fontSize: 14,
                  }}
                >
                  {i + 1}
                </span>
              </td>
              <td style={{ fontSize: 15, lineHeight: "24px", color: color.ink, verticalAlign: "top", paddingTop: 2 }}>{item}</td>
            </tr>
          </tbody>
        </table>
      ))}
    </Section>
  );
}

/** Big number with a caption (week summary). */
export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <td style={{ padding: "0 8px 0 0", verticalAlign: "top" }}>
      <div style={{ backgroundColor: color.blueTint, borderRadius: 12, padding: "14px 16px" }}>
        <div style={{ fontFamily: font.mono, fontWeight: 500, fontSize: 26, lineHeight: "30px", color: color.blueText }}>{value}</div>
        <div style={{ fontSize: 13, color: color.inkMuted }}>{label}</div>
      </div>
    </td>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", margin: "0 0 20px" }}>
      <tbody>
        <tr>{children}</tr>
      </tbody>
    </table>
  );
}
