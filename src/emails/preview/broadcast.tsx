import { BroadcastEmail } from "../templates/broadcast";

export default function Preview() {
  return (
    <BroadcastEmail
      companyName="Loja da Ana"
      preview="Olá Maria, tem novidade"
      blocks={[[[{ type: "text", value: "Olá Maria," }]], [[{ type: "bold", value: "Novo curso no ar!" }], [{ type: "link", href: "https://exemplo.com", label: "https://exemplo.com" }]]]}
      featured={{ title: "Curso de Fotografia", priceLabel: "R$ 197,00", imageUrl: null, url: "https://exemplo.com", cta: "Quero me inscrever" }}
      unsubscribeUrl="https://inboxy.braxentech.com/api/store/unsubscribe"
    />
  );
}
