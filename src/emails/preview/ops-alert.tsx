import { OpsAlertEmail } from "../templates/ops-alert";

export default function Preview() {
  return <OpsAlertEmail channels={["Loja: instagram — token expired"]} unanswered={["Clínica Sorriso"]} failures={["gmail (Loja): boom"]} adminUrl="https://inboxy.braxentech.com/admin" />;
}
