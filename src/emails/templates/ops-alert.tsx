import { Callout, CtaButton, EmailLayout, Paragraph, Title, Highlight } from "../components";
import { color, font } from "../theme";

export interface OpsAlertEmailProps {
  channels: string[];
  unanswered: string[];
  failures: string[];
  /** Link to /admin, or "" when the app URL is unknown. */
  adminUrl: string;
}

function Section2({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <>
      <p style={{ margin: "20px 0 8px", fontFamily: font.display, fontWeight: 800, fontSize: 18, color: color.ink }}>{title}</p>
      {items.slice(0, 20).map((item, i) => (
        <p key={i} style={{ margin: "0 0 6px", padding: "8px 12px", fontSize: 14, lineHeight: "20px", backgroundColor: color.paper, borderRadius: 8, color: color.ink }}>
          {item}
        </p>
      ))}
    </>
  );
}

/** Daily e-mail to Braxen staff when the operation needs attention. */
export function OpsAlertEmail({ channels, unanswered, failures, adminUrl }: OpsAlertEmailProps) {
  return (
    <EmailLayout preview="Resumo das últimas 24 horas da operação." footerNote="Alerta diário para a equipe da plataforma.">
      <Title>
        A operação precisa de <Highlight>atenção</Highlight>
      </Title>
      <Paragraph>Resumo das últimas 24 horas.</Paragraph>
      {channels.length ? <Callout tone="danger">{channels.length} {channels.length === 1 ? "canal com erro" : "canais com erro"}.</Callout> : null}
      <Section2 title="Canais com erro" items={channels} />
      <Section2 title="Clientes sem resposta" items={unanswered} />
      <Section2 title="Falhas" items={failures} />
      {adminUrl ? (
        <div style={{ marginTop: 20 }}>
          <CtaButton href={adminUrl}>Abrir o painel de saúde da operação</CtaButton>
        </div>
      ) : null}
    </EmailLayout>
  );
}
