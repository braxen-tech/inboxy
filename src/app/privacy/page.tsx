import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Política de Privacidade · Inboxy",
  description: "Como o Inboxy coleta, usa e protege os dados das empresas e dos clientes atendidos.",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Política de Privacidade" updatedAt="3 de dezembro de 2026">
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
    </LegalPage>
  );
}
