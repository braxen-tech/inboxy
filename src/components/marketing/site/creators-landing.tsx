import Link from "next/link";
import { buildBraxenWhatsAppUrl } from "@/lib/braxen-contact";
import { CREATOR_PLAN_COMPARISON, PLANS, TRIAL_DAYS, plansFor } from "@/lib/plans";
import { SiteRoot } from "./site-root";
import { CreatorTemplatesDemo } from "./creator-templates-demo";
import {
  Bridge, Chip, Faq, Float, Footer, GiantWord, Hero, HorizontalCards, IconCalendar, IconCheck,
  Loader, Nav, Pricing, Statement, Steps, StorePhone,
} from "./parts";

const SIGNUP = "/login?plan=creator_courses";
const SIGNUP_STORE = "/login?plan=creator_store";

/**
 * /creators — landing for paid traffic: content creators selling courses, digital products and mentoring.
 * Only promise what ships, and keep the trial honest (14 days, card required, cancel any time).
 */
export function CreatorsLanding() {
  const whatsapp = buildBraxenWhatsAppUrl();
  const fee = Number(process.env.STRIPE_PLATFORM_FEE_PERCENT ?? "4");
  const creatorPlans = plansFor("creator");
  const cheapest = Math.min(...creatorPlans.map((id) => PLANS[id].price));

  return (
    <SiteRoot>
      <Loader />
      <Nav
        links={[
          { href: "#recursos", label: "O que vender" },
          { href: "#templates", label: "Templates" },
          { href: "#precos", label: "Preços" },
          { href: "#duvidas", label: "Dúvidas" },
        ]}
        switchLink={{ href: "/", label: "Para empresas" }}
        cta={{ href: SIGNUP, label: "Criar minha loja" }}
      />
      <main id="top">
        <Hero
          words={["Venda.", "Entregue.", "Cresça."]}
          title="Inboxy para criadores — site profissional para vender cursos, e-books e mentorias"
          meta="Seu site de criador com cara de agência: cursos com vídeo, produtos digitais e mentorias, com pagamento e entrega automáticos."
          panelTitle={<>Seu site de criador. <em>Pronto pra vender.</em></>}
          panelText="Escolha um template, coloque seus produtos e compartilhe o link. A venda, a entrega e o acesso dos alunos acontecem sozinhos."
          panelActions={
            <>
              <Link className="btn btn--yellow btn--lg" href={SIGNUP} data-track="lead" data-plan="creator_courses">
                Testar {TRIAL_DAYS} dias grátis <span className="arr">→</span>
              </Link>
              <a className="btn btn--ghost-light btn--lg" href="#templates">Ver os templates</a>
            </>
          }
          rightBig={`${TRIAL_DAYS} dias`}
          rightSmall="grátis para testar · cancele quando quiser"
          phone={
            <StorePhone
              initial="M" name="Mariana Costa" url="inboxy…/s/marianacosta" chips={["Personal trainer", "Exemplo"]} cta="Ver loja completa →"
              products={[
                { t: "C", tone: "blue", name: "Curso: Treino em Casa", meta: "12 aulas · acesso imediato", price: "R$ 197" },
                { t: "M", tone: "coral", name: "Mentoria individual", meta: "60 min · link de agenda", price: "R$ 149" },
                { t: "E", tone: "yellow", name: "E-book: Guia de Nutrição", meta: "PDF · entrega por e-mail", price: "R$ 39" },
              ]}
            />
          }
          floats={
            <>
              <Float speed={1.6} style={{ left: "7%", top: "62%" }}><Chip icon={<IconCheck />} tone="yellow" title="Venda aprovada" sub="+R$ 197,00 · curso" /></Float>
              <Float speed={1.2} style={{ right: "8%", top: "30%" }}><Chip icon={<IconCalendar />} tone="coral" title="Mentoria vendida" sub="amanhã · 14:00" /></Float>
              <Float speed={2} style={{ right: "14%", top: "70%" }}><div className="bub bub--bot">Seu acesso já chegou no e-mail!<small>Inboxy · automático</small></div></Float>
              <Float speed={0.8} style={{ left: "16%", top: "24%" }}><div className="bub bub--in">Ainda tem vaga na mentoria?<small>WhatsApp · 09:41</small></div></Float>
              <Float speed={2.4} style={{ left: "40%", top: "16%" }}><div className="coin">R$</div></Float>
              <Float speed={1.4} style={{ right: "30%", top: "80%" }}><div className="coin" style={{ width: 48, height: 48, fontSize: 16 }}>+1</div></Float>
            </>
          }
        />

        <Statement
          label="Um site · tudo automático"
          aside="Troque o Linktree, a plataforma de cursos, o link de agenda e o envio manual de PDF por um só lugar."
          asideCta={{ href: "#precos", label: "Ver os planos" }}
        >
          Você cria o <span className="b">conteúdo</span>. O Inboxy cuida do <span className="b">site</span>, do pagamento, da entrega e do acesso dos alunos, <span className="y">e você só acompanha as vendas.</span>
        </Statement>

        <HorizontalCards
          id="recursos"
          title={<>Tudo o que<br />você cria.</>}
          lead="Uma página de venda para cada formato. Você foca no conteúdo; pagamento, entrega e acesso acontecem sozinhos."
          cards={[
            { color: "blue", shape: "yellow", title: "Cursos online", text: "Módulos e aulas em vídeo protegido, aula grátis de amostra e área do aluno com progresso.", tag: "Plano Loja + Cursos" },
            { color: "yellow", shape: "coral", title: "Produtos digitais", text: "E-books, templates e planilhas liberados na área do aluno assim que o pagamento é aprovado.", tag: "Arquivos até 100 MB" },
            { color: "ink", shape: "blue", title: "Mentorias", text: "Venda sessões individuais com o link da sua agenda.", tag: "Todos os planos" },
            { color: "coral", shape: "ink", title: "Aulas ao vivo", text: "Transmita para os seus alunos dentro da área do curso.", tag: "Plano Loja + Cursos" },
            { color: "white", shape: "blue", title: "Assinaturas", text: "Cobre mensal ou anual por um clube, uma comunidade ou um conteúdo recorrente.", tag: "Recorrência automática" },
            { color: "night", shape: "coral", title: "Cupons e e-mail", text: "Crie cupons de desconto e avise lançamentos para quem já comprou de você.", tag: "Todos os planos" },
          ]}
        />

        <CreatorTemplatesDemo />

        <section className="allin" aria-label="Quanto custa">
          <GiantWord text="Tudo em 1." />
          <h2 className="sr">Tudo em uma plataforma</h2>
          <div className="allin__grid">
            <div className="tools" id="tools">
              {[
                ["Site com link próprio", "Linktree, construtor de site"],
                ["Cursos e área do aluno", "Plataforma de cursos"],
                ["Vídeo protegido", "Hospedagem de vídeo"],
                ["Produtos digitais", "Loja de arquivos"],
                ["Venda de mentorias", "Link de pagamento avulso"],
                ["Aulas ao vivo", "Ferramenta de live"],
                ["E-mail para sua base", "Ferramenta de e-mail"],
                ["Cupons e assinaturas", "Checkout separado"],
              ].map(([a, b]) => (
                <div className="tool" key={a}><b>{a}</b><s>{b}</s></div>
              ))}
            </div>
            <div className="price" id="price">
              <span className="label">Com o Inboxy, a partir de</span>
              <div className="new">R$ <span id="newPrice" data-target={cheapest}>{cheapest}</span><small>/mês</small></div>
              <p>{TRIAL_DAYS} dias grátis para testar. Cancele quando quiser.</p>
              <Link className="btn btn--yellow btn--lg" href={SIGNUP_STORE} data-track="lead" data-plan="creator_store">
                Começar meu teste <span className="arr">→</span>
              </Link>
            </div>
          </div>
        </section>

        <Steps
          title="Do cadastro à primeira venda no mesmo dia."
          steps={[
            { k: "01", title: "Crie sua conta", text: `Escolha o plano e comece com ${TRIAL_DAYS} dias grátis.`, meta: "2 min", color: "white" },
            { k: "02", title: "Monte seu site", text: "Escolha um dos 10 templates, sua foto, uma capa, suas cores e seus textos.", meta: "10 min", color: "yellow" },
            { k: "03", title: "Adicione seus produtos", text: "Cursos, e-books, assinaturas ou mentorias. Conecte sua conta para receber.", meta: "15 min", color: "blue" },
            { k: "04", title: "Compartilhe o link", text: "Na bio do Instagram, no WhatsApp ou nos seus anúncios. O resto é automático.", meta: "24/7", color: "ink" },
          ]}
        />

        <Pricing
          id="precos"
          title={`Teste ${TRIAL_DAYS} dias grátis. Cancele quando quiser.`}
          lead={`Planos para criadores. Anual: pague 10 meses e leve 12. Em cada venda há uma taxa de ${fee}% da plataforma, além da tarifa da Stripe.`}
          trialDays={TRIAL_DAYS}
          comparison={CREATOR_PLAN_COMPARISON}
          footnote={null}
          plans={creatorPlans.map((id) => ({
            id,
            name: PLANS[id].name,
            tagline: PLANS[id].tagline,
            price: PLANS[id].price,
            features: PLANS[id].highlights,
            featured: id === "creator_courses",
          }))}
        />

        <Faq
          id="duvidas"
          title={<>Perguntas<br />frequentes.</>}
          items={[
            { q: "Preciso de cartão para testar?", a: `Sim. O teste dura ${TRIAL_DAYS} dias e a primeira cobrança só acontece depois disso. Você pode cancelar antes, sem pagar nada.` },
            { q: "Como eu recebo o dinheiro das vendas?", a: "Você conecta a sua conta na Stripe pelo painel. Cada venda cai na sua conta, já descontadas a taxa da plataforma e a tarifa da Stripe." },
            { q: `Quanto custa cada venda?`, a: `Além do plano, cobramos ${fee}% de cada venda. A Stripe cobra a tarifa dela pelo meio de pagamento.` },
            { q: "Qual a diferença entre os planos?", a: "O Loja vende produtos digitais, assinaturas e mentorias. O Loja + Cursos inclui tudo isso e mais cursos com vídeo, aulas ao vivo e mais usuários na equipe." },
            { q: "Meus vídeos ficam protegidos?", a: "Sim. As aulas tocam só para quem comprou, com links que expiram. A aula marcada como grátis aparece na página de venda." },
            { q: "Posso usar no meu Instagram?", a: "Sim. Cole o link do seu site na bio, nos stories ou nos anúncios. O site funciona no celular e no computador." },
            { q: "Consigo mudar de plano depois?", a: "Sim, quando quiser, pela área de assinatura do painel." },
          ]}
        />

        <Bridge
          color="night"
          shape="coral"
          label="Tem uma empresa?"
          title={<>Conheça o<br />Inboxy empresas.</>}
          text="Agente de IA no WhatsApp, no Telegram e no site, com agenda, cobrança pelo chat e uma caixa de entrada para a sua equipe."
          href="/"
          cta="Ver Inboxy para empresas"
        />

        <Footer
          id="comecar"
          title={<>Pronto pra<br /><span className="y">vender sozinho?</span></>}
          text={`Monte seu site hoje. ${TRIAL_DAYS} dias grátis para testar.`}
          primary={{ href: SIGNUP, label: "Criar minha loja" }}
          secondary={{ href: whatsapp, label: "Falar no WhatsApp", external: true }}
        />
      </main>
    </SiteRoot>
  );
}
