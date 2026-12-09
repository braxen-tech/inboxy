/**
 * Trial e-mails (pure: subject + HTML). Sent by src/application/services/trial-emails.ts.
 * Day 0 welcome, day 3 "connect a channel" (only if none), day 7 summary, and Stripe's trial_will_end.
 * Creator stores get their own welcome, day 3 ("publish your store", only if it is not live) and trial end;
 * no day 7 summary (it counts AI replies).
 */

export type TrialEmailKind = "welcome" | "day3_no_channel" | "day7_summary" | "trial_ending";

export interface TrialEmailInput {
  kind: TrialEmailKind;
  companyName: string;
  planName: string;
  /** e.g. https://inboxy.braxentech.com/minha-empresa */
  orgUrl: string;
  trialEndsAt: Date | null;
  aiReplies?: number;
  conversations?: number;
  /** Who the company is: customer service (default) or a creator store. */
  audience?: "business" | "creator";
}

/** E-mails for creator stores: about the page, the products and getting paid, never the AI or WhatsApp. */
function creatorTrialEmail(input: TrialEmailInput, company: string, plan: string, ends: string | null) {
  const store = `${input.orgUrl}/store`;
  switch (input.kind) {
    case "welcome":
      return {
        subject: "Bem-vindo ao Inboxy: sua loja no ar em 3 passos",
        html: layout(
          `Tudo pronto, ${company}!`,
          [
            `Seu teste grátis do plano <b>${plan}</b> começou${ends ? ` e vai até <b>${ends}</b>` : ""}. A cobrança só acontece depois disso, e você pode cancelar quando quiser.`,
            "Para começar a vender:",
            "1. <b>Monte a sua página</b>: escolha um template, coloque sua foto e seus textos.<br>2. <b>Cadastre o primeiro produto</b>: um curso, um material digital ou uma mentoria.<br>3. <b>Conecte a Stripe</b> para receber os pagamentos e publique a loja.",
          ],
          { label: "Montar minha loja", href: store },
        ),
      };
    case "day3_no_channel":
      return {
        subject: "Falta pouco: coloque sua loja no ar",
        html: layout(
          "Sua loja ainda não está no ar",
          [
            `${company}, a sua página ainda não foi publicada. Escolha um template, adicione um produto e clique em Publicar: leva poucos minutos.`,
            ends ? `Seu teste grátis vai até <b>${ends}</b>.` : "",
          ].filter(Boolean),
          { label: "Abrir minha loja", href: store },
        ),
      };
    case "day7_summary":
      return null;
    case "trial_ending":
      return {
        subject: ends ? `Seu teste grátis termina em ${ends}` : "Seu teste grátis está terminando",
        html: layout(
          "Seu teste grátis está terminando",
          [
            `${company}, o teste do plano <b>${plan}</b> termina${ends ? ` em <b>${ends}</b>` : " em breve"}. A partir daí a assinatura é cobrada no cartão cadastrado e a sua loja continua no ar sem interrupção.`,
            "Quer trocar de plano, atualizar o cartão ou cancelar? É só abrir Gerenciar assinatura.",
          ],
          { label: "Gerenciar assinatura", href: `${input.orgUrl}/billing` },
        ),
      };
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function formatDatePtBr(date: Date): string {
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
}

function layout(title: string, paragraphs: string[], cta: { label: string; href: string }): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${p}</p>`).join("");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f2933;max-width:560px">
<h2 style="font-size:20px;margin:0 0 16px">${title}</h2>${body}
<p style="margin:24px 0"><a href="${cta.href}" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${cta.label}</a></p>
<p style="color:#6b7280;font-size:13px;margin-top:32px">Inboxy · Responda este e-mail se precisar de ajuda.</p></div>`;
}

/** Subject and HTML, or null when this e-mail is not sent to this kind of company. */
export function trialEmail(input: TrialEmailInput): { subject: string; html: string } | null {
  const company = escapeHtml(input.companyName);
  const plan = escapeHtml(input.planName);
  const ends = input.trialEndsAt ? formatDatePtBr(input.trialEndsAt) : null;
  const start = `${input.orgUrl}/getting-started`;
  if (input.audience === "creator") return creatorTrialEmail(input, company, plan, ends);

  switch (input.kind) {
    case "welcome":
      return {
        subject: "Bem-vindo ao Inboxy: 3 passos para a IA começar a atender",
        html: layout(
          `Tudo pronto, ${company}!`,
          [
            `Seu teste grátis do plano <b>${plan}</b> começou${ends ? ` e vai até <b>${ends}</b>` : ""}. A cobrança só acontece depois disso, e você pode cancelar quando quiser.`,
            "Para a IA começar a atender seus clientes:",
            "1. <b>Ensine a IA sobre o seu negócio</b>: serviços, preços, horários e jeito de atender.<br>2. <b>Teste as respostas</b> com as perguntas que seus clientes fazem.<br>3. <b>Conecte o WhatsApp</b>, o Telegram ou o chat do seu site.",
          ],
          { label: "Abrir Primeiros passos", href: start },
        ),
      };
    case "day3_no_channel":
      return {
        subject: "Falta pouco: conecte seu WhatsApp ao Inboxy",
        html: layout(
          "Sua IA ainda não está atendendo",
          [
            `${company}, nenhum canal foi conectado ainda. Conecte o WhatsApp, o Telegram ou o chat do site para a IA começar a responder seus clientes de verdade.`,
            ends ? `Seu teste grátis vai até <b>${ends}</b>. Aproveite para ver a IA em ação.` : "",
          ].filter(Boolean),
          { label: "Conectar um canal", href: `${input.orgUrl}/integrations` },
        ),
      };
    case "day7_summary": {
      const replies = input.aiReplies ?? 0;
      const conversations = input.conversations ?? 0;
      return {
        subject: `Sua primeira semana no Inboxy: ${replies.toLocaleString("pt-BR")} respostas da IA`,
        html: layout(
          "Metade do teste grátis",
          [
            `Nesta semana a IA da ${company} respondeu <b>${replies.toLocaleString("pt-BR")}</b> mensagens em <b>${conversations.toLocaleString("pt-BR")}</b> conversas.`,
            "Dica: revise as conversas no Inbox e ajuste as instruções da IA onde ela pode responder melhor.",
            ends ? `O teste vai até <b>${ends}</b>.` : "",
          ].filter(Boolean),
          { label: "Ver conversas", href: `${input.orgUrl}/inbox` },
        ),
      };
    }
    case "trial_ending":
      return {
        subject: ends ? `Seu teste grátis termina em ${ends}` : "Seu teste grátis está terminando",
        html: layout(
          "Seu teste grátis está terminando",
          [
            `${company}, o teste do plano <b>${plan}</b> termina${ends ? ` em <b>${ends}</b>` : " em breve"}. A partir daí a assinatura é cobrada no cartão cadastrado e a IA continua atendendo sem interrupção.`,
            "Quer trocar de plano, atualizar o cartão ou cancelar? É só abrir Gerenciar assinatura.",
          ],
          { label: "Gerenciar assinatura", href: `${input.orgUrl}/billing` },
        ),
      };
  }
}
