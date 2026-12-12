import { InviteEmail } from "../templates/invite";

export default function Preview() {
  return <InviteEmail orgName="Clínica Sorriso" what="atender os clientes" link="https://inboxy.braxentech.com/invite/abc" ttlDays={7} />;
}
