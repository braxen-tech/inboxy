import { TrialEmail } from "../templates/trial";

export default function Preview() {
  return <TrialEmail kind="day7_summary" audience="business" companyName="Clínica Sorriso" planName="Profissional" endsAt="18/12/2026" aiReplies={1240} conversations={186} ctaUrl="https://inboxy.braxentech.com/clinica/inbox" ctaLabel="Ver conversas" preview="Primeira semana" billingUrl="https://inboxy.braxentech.com/clinica/billing" />;
}
