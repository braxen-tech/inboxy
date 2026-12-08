import { creatorMarketingEnabled } from "@/lib/features";
import { buildBraxenWhatsAppUrl } from "@/lib/braxen-contact";
import { SiteRoot } from "./site-root";
import {
  Bridge, ChatPhone, Chip, Float, Footer, GiantWord, Hero, HorizontalCards, IconCalendar, IconCheck,
  Loader, Nav, Pricing, Statement, Steps, StickyDashboard,
} from "./parts";
import { PLANS, PLAN_IDS, TRIAL_DAYS } from "@/lib/plans";

/**
 * Home page — focused on companies (AI agent + Inbox).
 * Only promise what ships: channels are WhatsApp, Telegram and the website chat.
 */
export function BusinessLanding() {
  const creators = creatorMarketingEnabled();
  const whatsapp = buildBraxenWhatsAppUrl();

  return (
    <SiteRoot>
      <Loader />
      <Nav
        links={[
          { href: "#painel", label: "Inbox e leads" },
          { href: "#agente", label: "Agente IA" },
          { href: "#como-funciona", label: "Como funciona" },
          { href: "#precos", label: "Preços" },
        ]}
        switchLink={creators ? { href: "/creators", label: "Para criadores" } : undefined}
        cta={{ href: "#comecar", label: "Falar com especialista" }}
      />
      <main id="top">
        <Hero
          words={["Atenda.", "Venda.", "Agende."]}
          title="Inboxy — atenda, venda e agende pelo WhatsApp, Telegram e site com um agente IA"
          meta="O agente de IA da sua empresa no WhatsApp, no Telegram e no seu site, com uma caixa de entrada para a sua equipe."
          panelTitle={<>Seu atendimento no automático. <em>Sua equipe no controle.</em></>}
          panelText="Conecte o WhatsApp, o Telegram e o chat do seu site. O agente responde, agenda horários e cobra pelos seus serviços. Quando precisa, sua equipe assume a conversa."
          panelActions={
            <>
              <a className="btn btn--yellow btn--lg" href={whatsapp} target="_blank" rel="noopener noreferrer">Falar com especialista <span className="arr">→</span></a>
              <a className="btn btn--ghost-light btn--lg" href="#painel">Ver como funciona</a>
            </>
          }
          rightBig="24/7"
          rightSmall="atendimento que não dorme"
          phone={<ChatPhone />}
          floats={
            <>
              <Float speed={1.6} style={{ left: "7%", top: "62%" }}><Chip icon={<IconCheck />} tone="yellow" title="Pagamento recebido" sub="+R$ 120,00 · Pix" /></Float>
              <Float speed={1.2} style={{ right: "8%", top: "30%" }}><Chip icon={<IconCalendar />} tone="coral" title="Horário agendado" sub="amanhã · 16:00" /></Float>
              <Float speed={2} style={{ right: "14%", top: "70%" }}><div className="bub bub--bot">Posso te ajudar com mais alguma coisa?<small>Agente IA · Site</small></div></Float>
              <Float speed={0.8} style={{ left: "16%", top: "24%" }}><div className="bub bub--in">Vocês abrem sábado?<small>WhatsApp · 09:41</small></div></Float>
              <Float speed={2.4} style={{ left: "40%", top: "16%" }}><div className="coin">IA</div></Float>
              <Float speed={1.4} style={{ right: "30%", top: "80%" }}><div className="coin" style={{ width: 48, height: 48, fontSize: 16 }}>+1</div></Float>
            </>
          }
        />

        <Statement
          label="Atendimento · vendas · agenda"
          aside="Troque o Calendly, os links de pagamento soltos e as planilhas de clientes por um só lugar."
          asideCta={{ href: "#painel", label: "Ver como funciona" }}
        >
          Seu cliente chama no <span className="b">WhatsApp</span>, no Telegram ou no site. O Inboxy <span className="b">responde</span>, tira dúvidas, agenda e cobra, <span className="y">e sua equipe entra só quando precisa.</span>
        </Statement>

        <StickyDashboard
          id="painel"
          label="Para empresas"
          title={<>Seu agente de IA.<br />Sua equipe.<br />Seus clientes.</>}
          features={[
            { hl: "dInbox", num: "01 — Conectar", title: "Conecte os canais da sua empresa", text: "Traga seu número de WhatsApp, seu bot do Telegram e o chat do seu site. Todas as conversas chegam em uma única caixa de entrada.", tags: ["WhatsApp", "Telegram", "Chat no site"] },
            { hl: "dInbox", num: "02 — Automatizar", title: "Um agente IA que resolve", text: "Treinado com as informações do seu negócio, ele responde, agenda horários e cobra pelos seus serviços. Quando precisa, passa para um humano." },
            { hl: "dInbox", num: "03 — Atender junto", title: "Sua equipe entra quando quiser", text: "Veja todas as conversas no Inbox, assuma o atendimento, deixe notas internas para o time e devolva a conversa para a IA." },
            { hl: "dStats", num: "04 — Conhecer seus clientes", title: "Cada conversa vira um lead", text: "A IA organiza cada contato como novo, interessado, cliente ou perdido, com um resumo do que ele quer. Filtre e exporte a lista quando precisar.", cta: { href: "#comecar", label: "Falar com especialista" } },
          ]}
        />

        <HorizontalCards
          id="agente"
          title={<>O que o<br />agente faz.</>}
          lead="Um atendente que conhece o seu negócio, trabalha 24 horas e nunca deixa cliente sem resposta."
          cards={[
            { color: "blue", shape: "yellow", title: "Responde dúvidas", text: "Preços, horários, endereço, políticas — tudo a partir da sua base de conhecimento e dos seus documentos.", tag: "Base de conhecimento" },
            { color: "yellow", shape: "coral", title: "Agenda horários", text: "Mostra os horários livres e confirma o agendamento na própria conversa.", tag: "Substitui Calendly" },
            { color: "ink", shape: "blue", title: "Vende e cobra", text: "Cobra pelos serviços da sua tabela, por Pix, boleto ou cartão, e avisa quando o pagamento cai.", tag: "Preço sempre certo" },
            { color: "coral", shape: "ink", title: "Chama um humano", text: "Quando o assunto pede, transfere para sua equipe com todo o histórico.", tag: "Sem cliente perdido" },
            { color: "white", shape: "blue", title: "Volta a chamar", text: "Se o cliente parou de responder, o agente retoma a conversa no momento certo.", tag: "Follow-up automático" },
            { color: "night", shape: "coral", title: "Organiza seus leads", text: "Cada conversa vira um contato classificado, com interesses, e-mail e consentimento para novidades.", tag: "LGPD" },
          ]}
        />

        <section className="allin" aria-label="Para quem">
          <GiantWord text="24/7." />
          <h2 className="sr">Atendimento 24 horas, 7 dias por semana</h2>
          <div className="allin__grid">
            <div className="segs" id="tools">
              <div className="seg"><span>01</span><div><b>Pet shops e veterinárias</b><small>Banho e tosa, consultas, horários livres e pagamento antecipado.</small></div></div>
              <div className="seg"><span>02</span><div><b>Clínicas e consultórios</b><small>Agendamento, dúvidas sobre procedimentos e pagamento antecipado.</small></div></div>
              <div className="seg"><span>03</span><div><b>Salões e barbearias</b><small>Horários livres, confirmação e cobrança na conversa.</small></div></div>
              <div className="seg"><span>04</span><div><b>Prestadores de serviço</b><small>Orçamentos, visitas e acompanhamento do cliente.</small></div></div>
            </div>
            <div className="price impl" id="price">
              <span className="label">Implementação sob medida</span>
              <div className="new" style={{ marginTop: 16 }}>Pronto em dias.</div>
              <p>Nossa equipe configura os canais, treina o agente com as informações do seu negócio e acompanha os primeiros resultados com você.</p>
              <a className="btn btn--yellow btn--lg" href={whatsapp} target="_blank" rel="noopener noreferrer">Falar no WhatsApp <span className="arr">→</span></a>
            </div>
          </div>
        </section>

        <Steps
          title="Do primeiro contato ao atendimento no automático."
          steps={[
            { k: "01", title: "Conecte seus canais", text: "WhatsApp, Telegram e o chat do seu site em uma só caixa de entrada.", meta: "Minutos", color: "white" },
            { k: "02", title: "Treine o agente", text: "Envie preços, serviços, horários e políticas. O agente aprende com a sua base de conhecimento.", meta: "1 dia", color: "yellow" },
            { k: "03", title: "Conecte a agenda e os pagamentos", text: "Cadastre seus serviços e conecte a agenda para o agente marcar e cobrar sozinho.", meta: "Minutos", color: "blue" },
            { k: "04", title: "Acompanhe no Inbox", text: "Conversas, agendamentos, cobranças e leads, com a sua equipe entrando quando precisa.", meta: "24/7", color: "ink" },
          ]}
        />

        <Pricing
          id="precos"
          title={`Teste ${TRIAL_DAYS} dias grátis. Cancele quando quiser.`}
          lead="Todos os planos incluem WhatsApp, Telegram, chat do site e transferência da IA para a sua equipe. Anual: pague 10 meses e leve 12."
          trialDays={TRIAL_DAYS}
          plans={PLAN_IDS.map((id) => ({
            id,
            name: PLANS[id].name,
            tagline: PLANS[id].tagline,
            price: PLANS[id].price,
            features: PLANS[id].highlights,
            featured: id === "professional",
          }))}
        />

        {creators && (
          <Bridge
            color="yellow"
            shape="blue"
            label="É criador de conteúdo?"
            title={<>Tem uma loja<br />pra você também.</>}
            text="Venda cursos, e-books e mentorias com seu próprio link — com pagamento e entrega automáticos."
            href="/creators"
            cta="Conhecer o Inboxy para criadores"
          />
        )}

        <Footer
          id="comecar"
          title={<>Pronto pra<br /><span className="y">atender sozinho?</span></>}
          text="Fale com um especialista e coloque o agente da sua empresa no ar."
          primary={{ href: whatsapp, label: "Falar no WhatsApp", external: true }}
          secondary={{ href: "/login?mode=signup", label: `Testar ${TRIAL_DAYS} dias grátis` }}
        />
      </main>
    </SiteRoot>
  );
}
