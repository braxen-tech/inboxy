import { Callout, CtaButton, EmailLayout, FallbackLink, Highlight, Paragraph, Strong, Title } from "../components";

export interface InviteEmailProps {
  orgName: string;
  /** "administrar o atendimento", "atender os clientes"… */
  what: string;
  link: string;
  ttlDays: number;
}

export function InviteEmail({ orgName, what, link, ttlDays }: InviteEmailProps) {
  return (
    <EmailLayout preview={`Você foi convidado(a) para ${what} de ${orgName} no Inboxy.`}>
      <Title>
        Você foi <Highlight>convidado(a)</Highlight>
      </Title>
      <Paragraph>
        Olá! Você foi convidado(a) para {what} de <Strong>{orgName}</Strong> no Inboxy.
      </Paragraph>
      <CtaButton href={link}>Aceitar convite</CtaButton>
      <FallbackLink href={link} label="Se o botão não abrir, copie este link:" />
      <Callout tone="info">O link vale por {ttlDays} dias. Se você não esperava este convite, ignore este e-mail.</Callout>
    </EmailLayout>
  );
}
