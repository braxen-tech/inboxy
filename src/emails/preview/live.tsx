import { LiveEmail } from "../templates/live";

export default function Preview() {
  return <LiveEmail locale="pt" heading="Nova live agendada" body={<p style={{ fontSize: 16, lineHeight: "26px" }}>Uma nova aula ao vivo foi agendada no curso <b>Fotografia</b>.</p>} ctaLabel="Acessar curso" courseUrl="https://inboxy.braxentech.com/portal/loja/courses/1" sellerName="Loja da Ana" preview="Nova live" />;
}
