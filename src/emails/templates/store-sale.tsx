import { Callout, CtaButton, EmailLayout, InfoCard, Paragraph, Title, Highlight } from "../components";
import type { EmailLocale } from "../theme";

export interface StoreSaleEmailProps {
  locale?: EmailLocale;
  title: string;
  intro: string;
  itemsLabel: string;
  items: string;
  amountLabel: string;
  amount: string | null;
  next: string;
  panelUrl: string;
  panelLabel: string;
}

/** New order in a creator's store (to the store owner). */
export function StoreSaleEmail({ locale = "pt", title, intro, itemsLabel, items, amountLabel, amount, next, panelUrl, panelLabel }: StoreSaleEmailProps) {
  return (
    <EmailLayout preview={intro} locale={locale}>
      <Title>
        <Highlight>{title}</Highlight>
      </Title>
      <Paragraph>{intro}</Paragraph>
      <InfoCard rows={[{ label: itemsLabel, value: items }, ...(amount ? [{ label: amountLabel, value: amount }] : [])]} />
      <Callout tone="info">{next}</Callout>
      <CtaButton href={panelUrl}>{panelLabel}</CtaButton>
    </EmailLayout>
  );
}
