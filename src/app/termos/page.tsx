import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Termos de Uso · Inboxy",
  description: "Regras de uso do Inboxy, serviço da Braxen Tech.",
};

export default function TermsPage() {
  return (
    <LegalPage title="Termos de Uso" updatedAt="3 de dezembro de 2026">
      <p>
        Estes termos regem o uso do Inboxy, serviço da Braxen Tech. Ao criar uma conta ou usar o serviço, você concorda
        com eles e com a <Link className="underline" href="/privacidade">Política de Privacidade</Link>.
      </p>

      <h2>O serviço</h2>
      <p>
        O Inboxy oferece um agente de IA que atende no WhatsApp, no Telegram e no chat do site, uma caixa de entrada
        para a equipe, agendamento no Google Agenda, cobrança pelo chat, gestão de leads e, no módulo Criador, loja e
        cursos. Os recursos disponíveis dependem do plano contratado.
      </p>

      <h2>Sua conta</h2>
      <ul>
        <li>Você é responsável pelos usuários que convida e pelo sigilo dos acessos.</li>
        <li>As informações de cadastro devem ser verdadeiras e mantidas atualizadas.</li>
        <li>Você deve ter autorização para conectar os canais, agendas e contas de pagamento que usar no Inboxy.</li>
      </ul>

      <h2>Uso permitido</h2>
      <p>Não é permitido usar o Inboxy para:</p>
      <ul>
        <li>enviar spam ou mensagens que violem as regras do WhatsApp, do Telegram ou de outros canais;</li>
        <li>atividades ilegais, fraude, ou conteúdo que viole direitos de terceiros;</li>
        <li>tentar acessar dados de outras empresas ou burlar limites e medidas de segurança.</li>
      </ul>

      <h2>Agente de IA</h2>
      <p>
        O agente responde com base nas informações e regras que você cadastra. Respostas de IA podem conter erros:
        revise sua base de conhecimento, acompanhe as conversas pelo Inbox e assuma o atendimento quando necessário.
        Preços e cobranças são calculados pelo sistema a partir da sua tabela de serviços, nunca pela IA.
      </p>

      <h2>Integrações de terceiros</h2>
      <p>
        Canais, Google Agenda, provedores de pagamento e de IA são serviços de terceiros, com termos próprios. Não
        respondemos por indisponibilidade ou mudanças desses serviços, mas avisamos quando algo afetar o Inboxy.
      </p>

      <h2>Planos e pagamento</h2>
      <p>
        Os valores e limites de cada plano são informados na contratação. Cobranças recorrentes podem ser canceladas a
        qualquer momento, valendo até o fim do período já pago. Períodos de teste ou piloto seguem as condições
        combinadas.
      </p>

      <h2>Disponibilidade e responsabilidade</h2>
      <p>
        Trabalhamos para manter o serviço disponível e seguro, mas ele é oferecido como está. Na extensão permitida
        pela lei, nossa responsabilidade se limita ao valor pago nos 12 meses anteriores ao evento.
      </p>

      <h2>Encerramento</h2>
      <p>
        Você pode encerrar a conta quando quiser. Podemos suspender contas que violem estes termos. Após o
        encerramento, os dados são excluídos conforme a Política de Privacidade.
      </p>

      <h2>Mudanças e foro</h2>
      <p>
        Podemos atualizar estes termos e avisaremos sobre mudanças relevantes. Aplica-se a lei brasileira.
      </p>
    </LegalPage>
  );
}
