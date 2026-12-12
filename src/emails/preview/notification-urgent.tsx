import { NotificationEmail } from "../templates/notification";

export default function Preview() {
  return <NotificationEmail title="O WhatsApp foi desconectado" body="A credencial venceu ou foi revogada. Enquanto isso, a IA não responde por esse canal." url="https://inboxy.braxentech.com/loja/integrations" orgName="Loja da Ana" platform={false} tone="danger" preferencesUrl="https://inboxy.braxentech.com/loja/settings" />;
}
