import type * as React from "react";
import { Callout, CtaButton, EmailLayout, FallbackLink, Highlight, Paragraph, Strong, Title } from "../components";
import { color, font } from "../theme";

/**
 * Supabase Auth e-mails. The text between {{ }} is Supabase's Go-template syntax: it is kept literally in the
 * generated HTML (supabase/templates/*.html) and Supabase fills it in when it sends.
 * Supabase sends one fixed language per project, so these are pt-BR.
 */
export type AuthEmailKind = "confirmation" | "magic_link" | "recovery" | "invite" | "email_change" | "reauthentication";

export const AUTH_VARS = {
  url: "{{ .ConfirmationURL }}",
  email: "{{ .Email }}",
  newEmail: "{{ .NewEmail }}",
  token: "{{ .Token }}",
} as const;

interface AuthCopy {
  /** Subject line of the e-mail (also written to the project's mailer subject). */
  subject: string;
  preview: string;
  title: React.ReactNode;
  body: React.ReactNode;
  cta?: string;
  ignore: string;
}

export const AUTH_COPY: Record<AuthEmailKind, AuthCopy> = {
  confirmation: {
    subject: "Confirme seu e-mail — Inboxy",
    preview: "Falta só um clique para ativar sua conta.",
    title: (
      <>
        Confirme seu <Highlight>e-mail</Highlight>
      </>
    ),
    body: (
      <>
        Obrigado por criar sua conta no Inboxy. Confirme que <Strong>{AUTH_VARS.email}</Strong> é seu para começar.
      </>
    ),
    cta: "Confirmar e-mail",
    ignore: "Se você não criou uma conta no Inboxy, ignore este e-mail.",
  },
  magic_link: {
    subject: "Seu link de acesso ao Inboxy",
    preview: "Entre no Inboxy com um clique.",
    title: (
      <>
        Seu link de <Highlight>acesso</Highlight>
      </>
    ),
    body: <>Clique no botão para entrar no Inboxy com {AUTH_VARS.email}. O link vale por pouco tempo e só funciona uma vez.</>,
    cta: "Entrar no Inboxy",
    ignore: "Se você não pediu este link, ignore este e-mail: ninguém entra na sua conta sem ele.",
  },
  recovery: {
    subject: "Redefinir sua senha — Inboxy",
    preview: "Escolha uma nova senha para a sua conta.",
    title: (
      <>
        Redefinir sua <Highlight>senha</Highlight>
      </>
    ),
    body: (
      <>
        Recebemos um pedido para redefinir a senha da conta <Strong>{AUTH_VARS.email}</Strong>. Clique no botão para escolher uma nova senha. O link expira em breve por segurança.
      </>
    ),
    cta: "Redefinir senha",
    ignore: "Se você não pediu esta alteração, ignore este e-mail. Sua senha continua a mesma.",
  },
  invite: {
    subject: "Você foi convidado(a) para o Inboxy",
    preview: "Aceite o convite e crie sua conta.",
    title: (
      <>
        Você foi <Highlight>convidado(a)</Highlight>
      </>
    ),
    body: <>Você recebeu um convite para entrar no Inboxy. Aceite para criar sua conta e começar.</>,
    cta: "Aceitar convite",
    ignore: "Se você não esperava este convite, ignore este e-mail.",
  },
  email_change: {
    subject: "Confirme seu novo e-mail — Inboxy",
    preview: "Confirme a troca do e-mail da sua conta.",
    title: (
      <>
        Confirme o <Highlight>novo e-mail</Highlight>
      </>
    ),
    body: (
      <>
        Você pediu para trocar o e-mail da conta de <Strong>{AUTH_VARS.email}</Strong> para <Strong>{AUTH_VARS.newEmail}</Strong>. Confirme para concluir a troca.
      </>
    ),
    cta: "Confirmar novo e-mail",
    ignore: "Se você não pediu esta troca, ignore este e-mail e considere trocar sua senha.",
  },
  reauthentication: {
    subject: "Seu código de confirmação — Inboxy",
    preview: "Use este código para confirmar a alteração.",
    title: (
      <>
        Seu <Highlight>código</Highlight>
      </>
    ),
    body: <>Digite este código no Inboxy para confirmar a alteração na sua conta:</>,
    ignore: "Se você não pediu este código, ignore este e-mail.",
  },
};

export function AuthEmail({ kind }: { kind: AuthEmailKind }) {
  const c = AUTH_COPY[kind];
  return (
    <EmailLayout preview={c.preview}>
      <Title>{c.title}</Title>
      <Paragraph>{c.body}</Paragraph>
      {kind === "reauthentication" ? (
        <p style={{ margin: "0 0 20px", padding: "16px 0", textAlign: "center", fontFamily: font.mono, fontWeight: 500, fontSize: 34, letterSpacing: "0.3em", backgroundColor: color.yellowTint, borderRadius: 12, color: color.ink }}>
          {AUTH_VARS.token}
        </p>
      ) : (
        <>
          <CtaButton href={AUTH_VARS.url}>{c.cta}</CtaButton>
          <FallbackLink href={AUTH_VARS.url} label="Se o botão não abrir, copie este link:" />
        </>
      )}
      <Callout tone="info">{c.ignore}</Callout>
    </EmailLayout>
  );
}
