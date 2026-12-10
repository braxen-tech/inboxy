import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { LegalPage } from "@/components/legal/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("privacy");
  return { title: `${t("title")} · Inboxy`, description: t("description") };
}

export default async function PrivacyPage() {
  const locale = await getLocale();
  const t = await getTranslations("privacy");
  return (
    <LegalPage title={t("title")} updatedAt={t("updatedAt")}>
      {locale === "en" ? <PrivacyEn /> : <PrivacyPt />}
    </LegalPage>
  );
}

function PrivacyPt() {
  return (
    <>
      <p>
        O Inboxy é um serviço da Braxen Tech que oferece um agente de IA para atendimento no WhatsApp, no Telegram e no
        chat do site, com caixa de entrada para a equipe, agenda, cobrança pelo chat e gestão de leads. Esta política
        explica quais dados tratamos, para quê e quais são os seus direitos, conforme a Lei Geral de Proteção de Dados
        (Lei 13.709/2018).
      </p>

      <h2>Quem é quem</h2>
      <p>
        A empresa que contrata o Inboxy (o &quot;cliente&quot;) decide como atender os próprios clientes e é a
        controladora dos dados das conversas. A Braxen Tech trata esses dados como operadora, seguindo as instruções do
        cliente. Para os dados de cadastro e de uso da conta do cliente, a Braxen Tech é a controladora.
      </p>

      <h2>Dados que tratamos</h2>
      <ul>
        <li>Conta: nome, e-mail, empresa e dados de acesso dos usuários do painel.</li>
        <li>
          Conversas: mensagens, nome, telefone ou identificador do canal, e-mail e outras informações que os clientes
          finais enviam nos canais conectados.
        </li>
        <li>Base de conhecimento: documentos e textos que o cliente envia para treinar o agente.</li>
        <li>Agendamentos e cobranças: horário, serviço, valor e status de pagamento.</li>
        <li>Dados técnicos: registros de acesso, erros e métricas de uso, para manter o serviço funcionando.</li>
      </ul>

      <h2>Para que usamos</h2>
      <ul>
        <li>Responder às mensagens com o agente de IA e permitir que a equipe do cliente atenda pelo Inbox.</li>
        <li>Agendar horários, gerar cobranças e organizar leads, conforme o cliente configurar.</li>
        <li>Faturamento, suporte, segurança e cumprimento de obrigações legais.</li>
      </ul>
      <p>Não vendemos dados pessoais e não usamos o conteúdo das conversas para publicidade.</p>

      <h2>Google Agenda</h2>
      <p>
        Quando o cliente conecta o Google Agenda, o Inboxy pede permissão para ver e editar eventos da agenda
        (escopo <code>calendar.events</code>). Usamos esse acesso apenas para:
      </p>
      <ul>
        <li>ler os horários ocupados e calcular os horários livres oferecidos aos clientes finais;</li>
        <li>criar na agenda os agendamentos feitos pelo agente de IA ou pelas mentorias.</li>
      </ul>
      <p>
        Não lemos e-mails, contatos ou outros dados da conta Google, não guardamos o conteúdo dos eventos que não foram
        criados pelo Inboxy e não compartilhamos dados do Google com terceiros, exceto quando necessário para
        prestar esse recurso ou por exigência legal. O token de acesso fica guardado criptografado e o cliente pode
        desconectar a agenda a qualquer momento em Integrações, o que revoga o acesso.
      </p>
      <p>
        O uso e a transferência, pelo Inboxy, de informações recebidas das APIs do Google para qualquer outro app
        obedecem à{" "}
        <a className="underline" href="https://developers.google.com/terms/api-services-user-data-policy">
          Política de Dados do Usuário dos Serviços de API do Google
        </a>
        , incluindo os requisitos de Uso Limitado.
      </p>

      <h2>Com quem compartilhamos</h2>
      <p>Usamos fornecedores para operar o serviço, sempre limitados ao necessário:</p>
      <ul>
        <li>hospedagem e banco de dados (Vercel e Supabase);</li>
        <li>modelos de IA (Anthropic ou OpenAI, ou a chave de IA do próprio cliente);</li>
        <li>canais de mensagem (Meta/WhatsApp e Telegram), e-mail (Resend) e pagamentos (Asaas e Stripe);</li>
        <li>Google, quando o cliente conecta o Google Agenda.</li>
      </ul>
      <p>Alguns desses fornecedores ficam fora do Brasil, com as garantias previstas na LGPD.</p>

      <h2>Cookies e medição de anúncios</h2>
      <p>
        Nas páginas públicas do Inboxy (como a página inicial, a página para criadores e o cadastro), só usamos
        cookies de medição se você aceitar no aviso de cookies. Com o seu aceite, carregamos o PostHog (estatísticas de
        uso) e o Pixel da Meta (medição de anúncios no Facebook e no Instagram). Se você recusar, nenhum dos dois é
        carregado. Também guardamos, por até 90 dias, a campanha que trouxe você ao site (parâmetros UTM e
        identificadores de clique de anúncio), para saber quais anúncios geram cadastros.
      </p>

      <h2>Segurança e retenção</h2>
      <p>
        Credenciais de canais, chaves de API e tokens ficam criptografados. O acesso aos dados de cada empresa é
        separado por conta e por permissão de usuário. Guardamos os dados enquanto a conta estiver ativa ou pelo prazo
        exigido por lei; o cliente pode pedir a exclusão dos dados da sua empresa.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados, e revogar consentimentos. Se você
        foi atendido por uma empresa que usa o Inboxy, fale primeiro com essa empresa; nós ajudamos no que couber a
        nós. Para receber novidades por e-mail, o consentimento é pedido na conversa e pode ser retirado pelo link de
        descadastro.
      </p>
    </>
  );
}

function PrivacyEn() {
  return (
    <>
      <p><em>This English version is provided for convenience. If it differs from the Portuguese version, the Portuguese version prevails.</em></p>
      <p>
        Inboxy is a Braxen Tech service that provides an AI agent for customer service on WhatsApp, Telegram and website
        chat, with a team inbox, booking, chat payments and lead management. This policy explains what data we process,
        why, and what your rights are, under Brazil’s General Data Protection Law (LGPD, Law 13.709/2018).
      </p>

      <h2>Who is who</h2>
      <p>
        The company that subscribes to Inboxy (the &quot;customer&quot;) decides how to serve its own customers and is
        the controller of conversation data. Braxen Tech processes that data as a processor, following the
        customer’s instructions. For the customer’s sign-up and account usage data, Braxen Tech is the controller.
      </p>

      <h2>Data we process</h2>
      <ul>
        <li>Account: name, e-mail, company and access data of dashboard users.</li>
        <li>
          Conversations: messages, name, phone number or channel identifier, e-mail and other information end
          customers send on the connected channels.
        </li>
        <li>Knowledge base: documents and text the customer uploads to train the agent.</li>
        <li>Bookings and charges: time, service, amount and payment status.</li>
        <li>Technical data: access logs, errors and usage metrics, to keep the service running.</li>
      </ul>

      <h2>What we use it for</h2>
      <ul>
        <li>Replying to messages with the AI agent and letting the customer’s team respond through the Inbox.</li>
        <li>Booking appointments, creating charges and organizing leads, as the customer configures.</li>
        <li>Billing, support, security and compliance with legal obligations.</li>
      </ul>
      <p>We do not sell personal data and do not use conversation content for advertising.</p>

      <h2>Google Calendar</h2>
      <p>
        When the customer connects Google Calendar, Inboxy asks for permission to view and edit calendar events
        (<code>calendar.events</code> scope). We use this access only to:
      </p>
      <ul>
        <li>read busy times and calculate the free slots offered to end customers;</li>
        <li>create calendar events for bookings made by the AI agent or for mentoring sessions.</li>
      </ul>
      <p>
        We do not read e-mails, contacts or other Google account data, we do not store the content of events not
        created by Inboxy, and we do not share Google data with third parties, except as needed to provide this
        feature or when required by law. The access token is stored encrypted and the customer can disconnect the
        calendar at any time in Integrations, which revokes access.
      </p>
      <p>
        Inboxy’s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
        <a className="underline" href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <h2>Who we share with</h2>
      <p>We use vendors to operate the service, always limited to what is necessary:</p>
      <ul>
        <li>hosting and database (Vercel and Supabase);</li>
        <li>AI models (Anthropic or OpenAI, or the customer’s own AI key);</li>
        <li>messaging channels (Meta/WhatsApp and Telegram), e-mail (Resend) and payments (Asaas and Stripe);</li>
        <li>Google, when the customer connects Google Calendar.</li>
      </ul>
      <p>Some of these vendors are located outside Brazil, with the safeguards required by the LGPD.</p>

      <h2>Cookies and ad measurement</h2>
      <p>
        On Inboxy’s public pages (such as the home page, the creators page and sign-up), we only use measurement cookies
        if you accept them in the cookie notice. With your consent, we load PostHog (usage statistics) and the Meta
        Pixel (ad measurement on Facebook and Instagram). If you decline, neither is loaded. We also keep, for up to 90
        days, the campaign that brought you to the site (UTM parameters and ad click identifiers), to learn which ads
        lead to sign-ups.
      </p>

      <h2>Security and retention</h2>
      <p>
        Channel credentials, API keys and tokens are stored encrypted. Access to each company’s data is separated by
        account and by user permission. We keep data while the account is active or for the period required by law;
        the customer can request deletion of their company’s data.
      </p>

      <h2>Your rights</h2>
      <p>
        You can request access, correction, portability or deletion of your data, and withdraw consent. If you were
        served by a company that uses Inboxy, contact that company first; we will help with whatever is up to us. To
        receive news by e-mail, consent is requested in the conversation and can be withdrawn through the unsubscribe
        link.
      </p>
    </>
  );
}
