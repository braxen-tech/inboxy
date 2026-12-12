import * as React from "react";
import { CtaButton, EmailLayout, Highlight, Title } from "../components";
import type { EmailLocale } from "../theme";

export interface LiveEmailProps {
  locale: EmailLocale;
  heading: string;
  /** Translated body (paragraphs), rendered with next-intl `t.rich`. */
  body: React.ReactNode;
  ctaLabel: string;
  courseUrl: string;
  /** Company that runs the course: the e-mail goes out in its name. */
  sellerName: string;
  preview: string;
}

/** A live lesson was scheduled: sent to the students of the course. */
export function LiveEmail({ locale, heading, body, ctaLabel, courseUrl, sellerName, preview }: LiveEmailProps) {
  return (
    <EmailLayout preview={preview} locale={locale} senderName={sellerName}>
      <Title>
        <Highlight>{heading}</Highlight>
      </Title>
      {body}
      <CtaButton href={courseUrl}>{ctaLabel}</CtaButton>
    </EmailLayout>
  );
}
