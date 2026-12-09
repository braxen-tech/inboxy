import type { Metadata } from "next";
import { CreatorsLanding } from "@/components/marketing/site/creators-landing";
import { TRIAL_DAYS } from "@/lib/plans";

const title = "Inboxy para criadores — site profissional para vender cursos, e-books e mentorias";
const description = `Monte um site com cara de agência, venda cursos com vídeo, produtos digitais, assinaturas e mentorias, com pagamento e entrega automáticos. ${TRIAL_DAYS} dias grátis.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/creators" },
  openGraph: { title, description, url: "/creators", type: "website", locale: "pt_BR", siteName: "Inboxy" },
  twitter: { card: "summary_large_image", title, description },
};

export default function CreatorsPage() {
  return <CreatorsLanding />;
}
