import { PurchaseEmail } from "../templates/purchase";

export default function Preview() {
  return <PurchaseEmail locale="en" heading="Purchase confirmed" greeting="Hi Maria!" body={<>Your payment is confirmed and <b>Preset Pack</b> is ready for you.</>} accessUrl="https://inboxy.braxentech.com/portal/loja/login" accessLabel="Sign in to my account" createAccountNote={null} preview="Purchase confirmed" />;
}
