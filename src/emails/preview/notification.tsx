import { NotificationEmail } from "../templates/notification";

export default function Preview() {
  return <NotificationEmail title="Nova venda: Curso de Fotografia" body="R$ 197,00 · Curso" url="https://inboxy.braxentech.com/loja/finances" orgName="Loja da Ana" platform={false} preferencesUrl="https://inboxy.braxentech.com/loja/settings" />;
}
