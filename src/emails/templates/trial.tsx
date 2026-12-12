import * as React from "react";
import { Callout, CtaButton, EmailLayout, Highlight, Paragraph, Stat, StatRow, Steps, Strong, Title } from "../components";

export type TrialEmailKind = "welcome" | "day3_no_channel" | "day7_summary" | "trial_ending";

export interface TrialEmailViewProps {
  kind: TrialEmailKind;
  audience: "business" | "creator";
  companyName: string;
  planName: string;
  /** dd/mm/yyyy, or null when unknown. */
  endsAt: string | null;
  aiReplies?: number;
  conversations?: number;
  /** Where the main button goes. */
  ctaUrl: string;
  ctaLabel: string;
  preview: string;
  billingUrl: string;
}

const fmt = (n: number) => n.toLocaleString("pt-BR");

export function TrialEmail(p: TrialEmailViewProps) {
  const creator = p.audience === "creator";
  const trialLine = (
    <Paragraph>
      Seu teste grátis do plano <Strong>{p.planName}</Strong> começou
      {p.endsAt ? (
        <>
          {" "}
          e vai até <Strong>{p.endsAt}</Strong>
        </>
      ) : null}
      . A cobrança só acontece depois disso, e você pode cancelar quando quiser.
    </Paragraph>
  );

  let body: React.ReactNode;
  switch (p.kind) {
    case "welcome":
      body = (
        <>
          <Title>
            Tudo <Highlight>pronto</Highlight>, {p.companyName}!
          </Title>
          {trialLine}
          <Paragraph>{creator ? "Para começar a vender:" : "Para a IA começar a atender seus clientes:"}</Paragraph>
          <Steps
            items={
              creator
                ? [
                    <><Strong>Monte a sua página</Strong>: escolha um template, coloque sua foto e seus textos.</>,
                    <><Strong>Cadastre o primeiro produto</Strong>: um curso, um material digital ou uma mentoria.</>,
                    <><Strong>Conecte a Stripe</Strong> para receber os pagamentos e publique a loja.</>,
                  ]
                : [
                    <><Strong>Ensine a IA sobre o seu negócio</Strong>: serviços, preços, horários e jeito de atender.</>,
                    <><Strong>Teste as respostas</Strong> com as perguntas que seus clientes fazem.</>,
                    <><Strong>Conecte o WhatsApp</Strong>, o Telegram ou o chat do seu site.</>,
                  ]
            }
          />
        </>
      );
      break;
    case "day3_no_channel":
      body = (
        <>
          <Title>{creator ? <>Sua loja ainda não está <Highlight>no ar</Highlight></> : <>Sua IA ainda não está <Highlight>atendendo</Highlight></>}</Title>
          <Paragraph>
            {creator
              ? `${p.companyName}, a sua página ainda não foi publicada. Escolha um template, adicione um produto e clique em Publicar: leva poucos minutos.`
              : `${p.companyName}, nenhum canal foi conectado ainda. Conecte o WhatsApp, o Telegram ou o chat do site para a IA começar a responder seus clientes de verdade.`}
          </Paragraph>
          {p.endsAt ? (
            <Callout>
              Seu teste grátis vai até <Strong>{p.endsAt}</Strong>.{creator ? "" : " Aproveite para ver a IA em ação."}
            </Callout>
          ) : null}
        </>
      );
      break;
    case "day7_summary":
      body = (
        <>
          <Title>
            Metade do teste <Highlight>grátis</Highlight>
          </Title>
          <Paragraph>Nesta semana a IA da {p.companyName} respondeu:</Paragraph>
          <StatRow>
            <Stat value={fmt(p.aiReplies ?? 0)} label="mensagens" />
            <Stat value={fmt(p.conversations ?? 0)} label="conversas" />
          </StatRow>
          <Paragraph>Dica: revise as conversas no Inbox e ajuste as instruções da IA onde ela pode responder melhor.</Paragraph>
          {p.endsAt ? <Paragraph muted>O teste vai até {p.endsAt}.</Paragraph> : null}
        </>
      );
      break;
    case "trial_ending":
      body = (
        <>
          <Title>
            Seu teste grátis está <Highlight>terminando</Highlight>
          </Title>
          <Paragraph>
            {p.companyName}, o teste do plano <Strong>{p.planName}</Strong> termina{p.endsAt ? <> em <Strong>{p.endsAt}</Strong></> : " em breve"}. A partir daí a
            assinatura é cobrada no cartão cadastrado e {creator ? "a sua loja continua no ar" : "a IA continua atendendo"} sem interrupção.
          </Paragraph>
          <Paragraph>Quer trocar de plano, atualizar o cartão ou cancelar? É só abrir Gerenciar assinatura.</Paragraph>
        </>
      );
      break;
  }

  return (
    <EmailLayout preview={p.preview} preferencesUrl={p.billingUrl}>
      {body}
      <CtaButton href={p.ctaUrl}>{p.ctaLabel}</CtaButton>
    </EmailLayout>
  );
}
