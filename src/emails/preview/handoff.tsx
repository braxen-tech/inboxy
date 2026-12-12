import { HandoffEmail } from "../templates/handoff";

export default function Preview() {
  return <HandoffEmail companyName="Clínica Sorriso" contactName="Maria Souza" channelLabel="WhatsApp" reasonText="A IA transferiu a conversa: agendamento pendente" assignedToRecipient={false} conversationUrl="https://inboxy.braxentech.com/clinica/inbox?c=1" />;
}
