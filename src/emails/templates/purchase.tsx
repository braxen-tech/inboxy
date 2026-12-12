import * as React from "react";
import { Callout, CtaButton, EmailLayout, Highlight, Paragraph, Title } from "../components";
import type { EmailLocale } from "../theme";

export interface PurchaseEmailProps {
  locale: EmailLocale;
  /** Big title ("Compra confirmada"). */
  heading: string;
  /** "Olá, Maria!", already translated. */
  greeting: string;
  /** Translated body; the caller emphasises the item name (next-intl `t.rich`). */
  body: React.ReactNode;
  accessUrl: string;
  accessLabel: string;
  /** Shown only when the buyer has no account yet. */
  createAccountNote: string | null;
  preview: string;
}

/** Delivery of a purchase: a digital product or a course enrollment (buyer e-mail, in the buyer's language). */
export function PurchaseEmail({ locale, heading, greeting, body, accessUrl, accessLabel, createAccountNote, preview }: PurchaseEmailProps) {
  return (
    <EmailLayout preview={preview} locale={locale}>
      <Title>
        <Highlight>{heading}</Highlight>
      </Title>
      <Paragraph>{greeting}</Paragraph>
      <Paragraph>{body}</Paragraph>
      <CtaButton href={accessUrl}>{accessLabel}</CtaButton>
      {createAccountNote ? <Callout tone="info">{createAccountNote}</Callout> : null}
    </EmailLayout>
  );
}
