import { TrialEmail } from "../templates/trial";

export default function Preview() {
  return <TrialEmail kind="welcome" audience="business" companyName="Clínica Sorriso" planName="Profissional" endsAt="18/12/2026" ctaUrl="https://inboxy.braxentech.com/clinica/getting-started" ctaLabel="Abrir Primeiros passos" preview="3 passos" billingUrl="https://inboxy.braxentech.com/clinica/billing" />;
}
