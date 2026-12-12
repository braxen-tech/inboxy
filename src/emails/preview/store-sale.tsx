import { StoreSaleEmail } from "../templates/store-sale";

export default function Preview() {
  return <StoreSaleEmail title="Nova venda" intro="Você recebeu um novo pedido pela sua loja Inboxy." itemsLabel="Itens" items="Pack de Presets x1" amountLabel="Valor" amount="R$ 97,00" next="Combine a entrega/atendimento com o cliente pelo seu canal habitual." panelUrl="https://inboxy.braxentech.com/loja/finances" panelLabel="Ver vendas" />;
}
