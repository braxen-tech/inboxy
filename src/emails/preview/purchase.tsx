import { PurchaseEmail } from "../templates/purchase";

export default function Preview() {
  return <PurchaseEmail locale="pt" heading="Compra confirmada" greeting="Olá, Maria!" body={<>Seu pagamento foi confirmado e <b>Pack de Presets</b> já está disponível.</>} accessUrl="https://inboxy.braxentech.com/portal/loja/signup" accessLabel="Criar minha conta" createAccountNote="Use este mesmo e-mail para criar sua conta — sua compra já estará vinculada automaticamente." preview="Compra confirmada" />;
}
