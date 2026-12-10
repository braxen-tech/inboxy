import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("terms");
  return { title: `${t("title")} · Inboxy`, description: t("description") };
}

export default async function TermsPage() {
  const locale = await getLocale();
  const t = await getTranslations("terms");
  return (
    <LegalPage title={t("title")} updatedAt={t("updatedAt")}>
      {locale === "en" ? <TermsEn /> : <TermsPt />}
    </LegalPage>
  );
}

function TermsPt() {
  return (
    <>
      <p>
        Estes termos regem o uso do Inboxy, serviço da Braxen Tech. Ao criar uma conta ou usar o serviço, você concorda
        com eles e com a <Link className="underline" href="/privacy">Política de Privacidade</Link>.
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
    </>
  );
}

function TermsEn() {
  return (
    <>
      <p><em>This English version is provided for convenience. If it differs from the Portuguese version, the Portuguese version prevails.</em></p>
      <p>
        These terms govern the use of Inboxy, a Braxen Tech service. By creating an account or using the service, you
        agree to them and to the <Link className="underline" href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>The service</h2>
      <p>
        Inboxy offers an AI agent that serves customers on WhatsApp, Telegram and website chat, a team inbox, Google
        Calendar booking, chat payments, lead management and, in the Creator module, a store and courses. Available
        features depend on the plan you subscribe to.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You are responsible for the users you invite and for keeping access credentials confidential.</li>
        <li>Sign-up information must be accurate and kept up to date.</li>
        <li>You must be authorized to connect the channels, calendars and payment accounts you use in Inboxy.</li>
      </ul>

      <h2>Acceptable use</h2>
      <p>You may not use Inboxy to:</p>
      <ul>
        <li>send spam or messages that break the rules of WhatsApp, Telegram or other channels;</li>
        <li>engage in illegal activity, fraud, or content that infringes third-party rights;</li>
        <li>try to access other companies’ data or bypass limits and security measures.</li>
      </ul>

      <h2>AI agent</h2>
      <p>
        The agent replies based on the information and rules you provide. AI replies may contain mistakes: review your
        knowledge base, follow conversations in the Inbox and take over when needed. Prices and charges are calculated
        by the system from your service list, never by the AI.
      </p>

      <h2>Third-party integrations</h2>
      <p>
        Channels, Google Calendar, payment and AI providers are third-party services with their own terms. We are not
        liable for their unavailability or changes, but we will let you know when something affects Inboxy.
      </p>

      <h2>Plans and payment</h2>
      <p>
        Prices and limits for each plan are shown at sign-up. Recurring charges can be cancelled at any time and remain
        valid until the end of the period already paid. Trial or pilot periods follow the agreed conditions.
      </p>

      <h2>Availability and liability</h2>
      <p>
        We work to keep the service available and secure, but it is provided as is. To the extent permitted by law, our
        liability is limited to the amount paid in the 12 months before the event.
      </p>

      <h2>Termination</h2>
      <p>
        You can close your account at any time. We may suspend accounts that violate these terms. After closure, data
        is deleted as described in the Privacy Policy.
      </p>

      <h2>Changes and governing law</h2>
      <p>We may update these terms and will notify you of relevant changes. Brazilian law applies.</p>
    </>
  );
}
