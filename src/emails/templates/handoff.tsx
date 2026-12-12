import { Callout, CtaButton, EmailLayout, InfoCard, Paragraph, Strong, Title } from "../components";

export interface HandoffEmailProps {
  companyName: string;
  contactName: string;
  channelLabel: string | null;
  /** Why the conversation came to a person. */
  reasonText: string;
  assignedToRecipient: boolean;
  conversationUrl: string;
  preferencesUrl?: string | null;
}

export function HandoffEmail({ companyName, contactName, channelLabel, reasonText, assignedToRecipient, conversationUrl, preferencesUrl }: HandoffEmailProps) {
  const heading = assignedToRecipient ? "Novo atendimento para você" : "Cliente aguardando atendimento";
  return (
    <EmailLayout
      preview={`${contactName} precisa de atendimento humano.`}
      preferencesUrl={preferencesUrl}
      footerNote={`Você recebe este e-mail porque faz parte da equipe de atendimento de ${companyName}.`}
    >
      <Title>{heading}</Title>
      <Callout title={contactName}>{reasonText}</Callout>
      <InfoCard
        rows={[
          { label: "Cliente", value: contactName },
          ...(channelLabel ? [{ label: "Canal", value: channelLabel }] : []),
          { label: "Empresa", value: companyName },
        ]}
      />
      <Paragraph>
        {assignedToRecipient ? (
          <>
            A conversa está em <Strong>Minhas</Strong> no Inbox. A IA não responde mais nela até alguém devolver para a IA.
          </>
        ) : (
          <>
            A conversa está em <Strong>Não atribuídas</Strong> no Inbox. Quem assumir primeiro fica com ela. A IA não responde mais nela até alguém devolver para a IA.
          </>
        )}
      </Paragraph>
      <CtaButton href={conversationUrl}>Abrir conversa</CtaButton>
    </EmailLayout>
  );
}
