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
        com eles e com a <Link className="underline" href="/privacy">Política de Privacidade</Link>. Se usar o Inboxy em
        nome de uma empresa, você declara ter poderes para aceitar estes termos por ela.
      </p>

      <h2>O serviço</h2>
      <p>
        O Inboxy oferece um agente de IA que atende no WhatsApp, no Instagram, no Telegram, no e-mail e no chat do site,
        uma caixa de entrada para a equipe, agendamento, cobrança pelo chat, gestão de leads e, no módulo Criador, loja
        online, cursos e mentorias. Os recursos disponíveis dependem do plano contratado e podem mudar com o tempo:
        recursos novos podem entrar em teste (beta) e recursos antigos podem ser substituídos, com aviso quando a mudança
        afetar o seu uso.
      </p>

      <h2>Sua conta</h2>
      <ul>
        <li>Você é responsável pelos usuários que convida, pelos papéis que dá a cada um e pelo sigilo dos acessos.</li>
        <li>As informações de cadastro devem ser verdadeiras e mantidas atualizadas.</li>
        <li>Você deve ter autorização para conectar os canais, agendas, contas de e-mail e de pagamento que usar no Inboxy.</li>
        <li>Avise-nos assim que perceber um acesso indevido à sua conta.</li>
      </ul>

      <h2>Uso permitido</h2>
      <p>Não é permitido usar o Inboxy para:</p>
      <ul>
        <li>enviar spam ou mensagens que violem as regras do WhatsApp, do Instagram, do Telegram ou de outros canais;</li>
        <li>vender produtos ou serviços ilegais, enganosos ou que violem direitos de terceiros (incluindo direitos autorais e de marca);</li>
        <li>fraude, lavagem de dinheiro, pirâmides financeiras ou promessas de ganho garantido;</li>
        <li>tentar acessar dados de outras empresas, burlar limites e medidas de segurança ou sobrecarregar o serviço.</li>
      </ul>
      <p>
        Podemos remover conteúdo, pausar uma loja ou suspender uma conta que viole estas regras, com aviso sempre que
        possível. As plataformas de mensagem têm políticas próprias e podem bloquear números ou perfis por conta própria;
        o uso dentro dessas políticas é sua responsabilidade.
      </p>

      <h2>Agente de IA</h2>
      <p>
        O agente responde com base nas informações, documentos e regras que você cadastra. Respostas geradas por IA
        podem conter erros, omissões ou informações desatualizadas, e não substituem orientação profissional (jurídica,
        médica, financeira ou outra). Você é responsável pelo que o agente diz em nome da sua empresa: revise a base de
        conhecimento, acompanhe as conversas pelo Inbox e assuma o atendimento quando necessário. Preços e cobranças são
        calculados pelo sistema a partir do seu catálogo, nunca pela IA.
      </p>

      <h2>Loja, cursos e vendas (módulo Criador)</h2>
      <p>
        Quando você vende pela sua loja ou pelo chat, você é o vendedor: o Inboxy fornece a tecnologia (página, checkout,
        área de membros e entrega) e não é parte da venda. Por isso:
      </p>
      <ul>
        <li>
          o conteúdo, a qualidade, a oferta, a publicidade, a entrega e o suporte dos seus produtos são de sua inteira
          responsabilidade;
        </li>
        <li>
          você deve cumprir o Código de Defesa do Consumidor, inclusive o direito de arrependimento de 7 dias nas compras
          on-line, e informar com clareza preço, condições e política de reembolso;
        </li>
        <li>
          os pagamentos são processados por provedores de pagamento (como Stripe, Asaas e Mercado Pago), na sua conta
          junto a eles. Reembolsos, contestações (chargebacks), retenções, prazos de repasse e taxas desses provedores
          seguem as regras deles;
        </li>
        <li>
          a taxa do Inboxy sobre vendas, quando houver, é informada no plano. Em reembolso ou contestação, valores já
          repassados a você podem ser descontados conforme as regras do provedor de pagamento;
        </li>
        <li>impostos e notas fiscais das suas vendas são de sua responsabilidade.</li>
      </ul>

      <h2>Seus dados e os dos seus clientes</h2>
      <p>
        Os dados e conteúdos que você coloca no Inboxy continuam seus. Você nos dá apenas a licença necessária para
        guardá-los, processá-los e exibi-los para prestar o serviço. Em relação aos dados pessoais dos seus clientes,
        você é o controlador e a Braxen Tech é a operadora, como explicado na Política de Privacidade: cabe a você ter
        base legal para tratá-los e para enviar mensagens e e-mails a eles. Recomendamos manter cópias próprias das
        informações importantes; você pode exportar seus leads e dados pelo painel.
      </p>

      <h2>Integrações de terceiros</h2>
      <p>
        Canais de mensagem, Google, provedores de pagamento, de vídeo, de e-mail e de IA são serviços de terceiros, com
        termos próprios. Não respondemos por indisponibilidade, bloqueios, mudanças de regra ou de preço desses
        serviços, mas avisamos quando algo afetar o Inboxy e trabalhamos para restabelecer o funcionamento.
      </p>

      <h2>Planos e pagamento</h2>
      <p>
        Os valores e limites de cada plano são informados na contratação. O uso além do incluído no plano (por exemplo,
        horas de vídeo) pode ser cobrado conforme a tabela vigente. Cobranças recorrentes podem ser canceladas a qualquer
        momento e valem até o fim do período já pago, sem reembolso proporcional, salvo exigência legal. Períodos de
        teste seguem as condições informadas. Podemos reajustar preços com aviso prévio de pelo menos 30 dias.
      </p>

      <h2>Disponibilidade, erros e garantias</h2>
      <p>
        Trabalhamos para manter o Inboxy disponível, seguro e funcionando bem, mas nenhum software é livre de falhas. O
        serviço é oferecido &quot;como está&quot; e &quot;conforme disponível&quot;: podem ocorrer erros, interrupções,
        lentidão, manutenções e perda de mensagens ou eventos enviados por serviços de terceiros. Não garantimos que o
        serviço funcionará sem interrupção ou sem erros, nem resultados de vendas, de atendimento ou de faturamento.
        Quando identificamos um problema, corrigimos o mais rápido possível e avisamos quando ele afeta você.
      </p>

      <h2>Limitação de responsabilidade</h2>
      <p>Na extensão permitida pela lei:</p>
      <ul>
        <li>
          não respondemos por danos indiretos, lucros cessantes, perda de receita, de oportunidade ou de dados, nem por
          danos decorrentes de respostas da IA, de serviços de terceiros, de caso fortuito ou força maior, ou do uso do
          serviço em desacordo com estes termos;
        </li>
        <li>
          nossa responsabilidade total, por qualquer causa, se limita ao valor que você nos pagou nos 12 meses anteriores
          ao evento.
        </li>
      </ul>
      <p>
        Nada nestes termos afasta direitos que a lei não permite afastar, como os do consumidor nos casos em que o Código
        de Defesa do Consumidor se aplica.
      </p>
      <p>
        Você se compromete a nos ressarcir por reclamações de terceiros (incluindo seus clientes e alunos) causadas por
        seus produtos, conteúdos, mensagens ou pelo descumprimento destes termos.
      </p>

      <h2>Encerramento</h2>
      <p>
        Você pode encerrar a conta quando quiser. Podemos suspender ou encerrar contas que violem estes termos, que
        apresentem risco de fraude ou por ordem legal. Após o encerramento, os dados são excluídos conforme a Política de
        Privacidade, exceto o que a lei exigir guardar.
      </p>

      <h2>Mudanças e foro</h2>
      <p>
        Podemos atualizar estes termos. Mudanças relevantes são avisadas com antecedência pelo painel ou por e-mail;
        continuar usando o serviço depois delas significa aceitá-las. Aplica-se a lei brasileira, e fica eleito o foro do
        domicílio da Braxen Tech, ressalvado o foro do consumidor quando a lei o garantir.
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
        agree to them and to the <Link className="underline" href="/privacy">Privacy Policy</Link>. If you use Inboxy on
        behalf of a company, you confirm you are authorized to accept these terms for it.
      </p>

      <h2>The service</h2>
      <p>
        Inboxy offers an AI agent that serves customers on WhatsApp, Instagram, Telegram, e-mail and website chat, a
        team inbox, booking, chat payments, lead management and, in the Creator module, an online store, courses and
        mentoring. Available features depend on your plan and may change over time: new features may launch in beta and
        older ones may be replaced, with notice when the change affects you.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You are responsible for the users you invite, the roles you give them and keeping access confidential.</li>
        <li>Sign-up information must be accurate and kept up to date.</li>
        <li>You must be authorized to connect the channels, calendars, e-mail and payment accounts you use in Inboxy.</li>
        <li>Tell us as soon as you notice unauthorized access to your account.</li>
      </ul>

      <h2>Acceptable use</h2>
      <p>You may not use Inboxy to:</p>
      <ul>
        <li>send spam or messages that break the rules of WhatsApp, Instagram, Telegram or other channels;</li>
        <li>sell illegal or misleading products or services, or ones that infringe third-party rights (including copyright and trademarks);</li>
        <li>commit fraud, money laundering, pyramid schemes or promises of guaranteed income;</li>
        <li>try to access other companies’ data, bypass limits and security measures, or overload the service.</li>
      </ul>
      <p>
        We may remove content, pause a store or suspend an account that breaks these rules, with notice whenever
        possible. Messaging platforms have their own policies and may block numbers or profiles on their own; using them
        within those policies is your responsibility.
      </p>

      <h2>AI agent</h2>
      <p>
        The agent replies based on the information, documents and rules you provide. AI-generated replies may contain
        mistakes, omissions or outdated information, and are not professional advice (legal, medical, financial or
        other). You are responsible for what the agent says on behalf of your company: review your knowledge base,
        follow conversations in the Inbox and take over when needed. Prices and charges are calculated by the system from
        your catalog, never by the AI.
      </p>

      <h2>Store, courses and sales (Creator module)</h2>
      <p>
        When you sell through your store or the chat, you are the seller: Inboxy provides the technology (page, checkout,
        members area and delivery) and is not a party to the sale. Therefore:
      </p>
      <ul>
        <li>the content, quality, offer, advertising, delivery and support of your products are entirely your responsibility;</li>
        <li>
          you must follow consumer protection law, including the 7-day right of withdrawal for online purchases in
          Brazil, and clearly state price, conditions and refund policy;
        </li>
        <li>
          payments are processed by payment providers (such as Stripe, Asaas and Mercado Pago) in your account with them.
          Refunds, chargebacks, holds, payout schedules and their fees follow their rules;
        </li>
        <li>
          Inboxy’s fee on sales, if any, is shown in your plan. On a refund or chargeback, amounts already paid out to you
          may be deducted under the payment provider’s rules;
        </li>
        <li>taxes and invoices for your sales are your responsibility.</li>
      </ul>

      <h2>Your data and your customers’ data</h2>
      <p>
        The data and content you put in Inboxy remain yours. You grant us only the license needed to store, process and
        display them to provide the service. For your customers’ personal data you are the controller and Braxen Tech is
        the processor, as explained in the Privacy Policy: you must have a legal basis to process it and to send messages
        and e-mails to them. We recommend keeping your own copies of important information; you can export your leads
        and data from the dashboard.
      </p>

      <h2>Third-party integrations</h2>
      <p>
        Messaging channels, Google, payment, video, e-mail and AI providers are third-party services with their own
        terms. We are not liable for their unavailability, blocks, rule or price changes, but we will let you know when
        something affects Inboxy and work to restore it.
      </p>

      <h2>Plans and payment</h2>
      <p>
        Prices and limits for each plan are shown at sign-up. Usage beyond what the plan includes (for example, video
        hours) may be charged at the current rates. Recurring charges can be cancelled at any time and remain valid until
        the end of the period already paid, without pro-rata refunds unless required by law. Trials follow the stated
        conditions. We may change prices with at least 30 days’ notice.
      </p>

      <h2>Availability, errors and warranties</h2>
      <p>
        We work to keep Inboxy available, secure and working well, but no software is free of faults. The service is
        provided &quot;as is&quot; and &quot;as available&quot;: errors, interruptions, slowness, maintenance and loss of
        messages or events sent by third-party services may happen. We do not guarantee uninterrupted or error-free
        operation, nor sales, support or revenue results. When we find a problem we fix it as quickly as possible and let
        you know when it affects you.
      </p>

      <h2>Limitation of liability</h2>
      <p>To the extent permitted by law:</p>
      <ul>
        <li>
          we are not liable for indirect damages, lost profits, lost revenue, opportunity or data, nor for damages caused
          by AI replies, third-party services, acts of God or force majeure, or use of the service against these terms;
        </li>
        <li>our total liability, for any cause, is limited to the amount you paid us in the 12 months before the event.</li>
      </ul>
      <p>
        Nothing in these terms removes rights the law does not allow to be removed, such as consumer rights where
        consumer protection law applies.
      </p>
      <p>
        You agree to reimburse us for third-party claims (including from your customers and students) caused by your
        products, content, messages or breach of these terms.
      </p>

      <h2>Termination</h2>
      <p>
        You can close your account at any time. We may suspend or close accounts that break these terms, show a fraud
        risk or by legal order. After closure, data is deleted as described in the Privacy Policy, except what the law
        requires us to keep.
      </p>

      <h2>Changes and governing law</h2>
      <p>
        We may update these terms. Relevant changes are announced in advance in the dashboard or by e-mail; continuing to
        use the service afterwards means accepting them. Brazilian law applies, and the courts of Braxen Tech’s domicile
        are chosen, except for the consumer’s forum where the law guarantees it.
      </p>
    </>
  );
}
