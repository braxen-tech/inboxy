import { Callout, CtaButton, EmailLayout, Paragraph, Title } from "../components";

export interface NotificationEmailProps {
  title: string;
  body: string;
  /** Absolute link to the page in the panel. */
  url: string;
  /** Company the notice is about (Braxen staff see which one). */
  orgName: string;
  platform: boolean;
  /** Problems get the red box; everything else a yellow one. */
  tone?: "highlight" | "danger";
  preferencesUrl?: string | null;
}

/** Generic panel notice: sales, leads, channels, domains, plan billing and the hourly digest. */
export function NotificationEmail({ title, body, url, orgName, platform, tone = "highlight", preferencesUrl }: NotificationEmailProps) {
  return (
    <EmailLayout
      preview={body}
      preferencesUrl={platform ? null : preferencesUrl}
      footerNote={platform ? `Aviso de plataforma sobre ${orgName}.` : `Você recebe este aviso como administrador de ${orgName}.`}
    >
      <Title>{title}</Title>
      {tone === "danger" ? <Callout tone="danger">{body}</Callout> : <Paragraph>{body}</Paragraph>}
      <CtaButton href={url}>Abrir no Inboxy</CtaButton>
    </EmailLayout>
  );
}
