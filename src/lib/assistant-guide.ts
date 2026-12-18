import type { FeatureKey } from "@/lib/plan-features";

/**
 * Where things are in the dashboard, for the assistant's "how do I ..." answers. One entry per task, gated by the
 * same features as the menu (src/components/dashboard/dashboard-shell.tsx). Update both when a screen moves.
 */
export interface GuideEntry {
  task: string;
  /** Relative to /{orgSlug}; "/editor/{org}" style absolute paths start with "/". */
  path: string;
  steps: string;
  /** Any of them unlocks the entry; empty = every plan. */
  features: readonly FeatureKey[];
  keywords: readonly string[];
}

export const PANEL_GUIDE: readonly GuideEntry[] = [
  { task: "Ver o resumo do dia", path: "home", steps: "Início mostra conversas, vendas e agenda do dia.", features: [], keywords: ["inicio", "resumo", "painel"] },
  { task: "Conectar WhatsApp, Instagram, Telegram ou e-mail", path: "getting-started", steps: "Em Primeiros passos, escolha o canal e siga o passo a passo de conexão.", features: ["whatsapp", "instagram", "telegram", "email_channel"], keywords: ["whatsapp", "instagram", "telegram", "canal", "conectar"] },
  { task: "Responder clientes no Inbox", path: "inbox", steps: "Abra a conversa, escreva no campo de resposta. A conversa sai da IA e vai para você. Use 'Devolver à IA' para ela voltar a atender.", features: ["inbox"], keywords: ["inbox", "responder", "conversa", "atendimento", "humano"] },
  { task: "Mudar as instruções e o tom da IA que atende clientes", path: "agent?tab=instrucoes", steps: "Agente IA → Instruções: informações do negócio, tom de voz, perguntas frequentes e regras. Salve e teste na aba Testar.", features: [], keywords: ["agente", "instrucoes", "prompt", "tom", "faq", "ia"] },
  { task: "Testar a IA antes de publicar", path: "agent?tab=testar", steps: "Agente IA → Testar: converse como se fosse um cliente.", features: [], keywords: ["testar", "simular"] },
  { task: "Adicionar documentos à base de conhecimento", path: "kb", steps: "Envie PDFs ou textos. A IA passa a consultar esse conteúdo nas respostas.", features: ["knowledge_base"], keywords: ["base", "conhecimento", "documento", "pdf"] },
  { task: "Ver e organizar leads no funil", path: "leads", steps: "Leads mostra o funil por etapa. Arraste o card para mudar a etapa ou abra para ver o histórico.", features: ["leads"], keywords: ["lead", "funil", "contato", "etapa"] },
  { task: "Ver clientes e enviar e-mails para a base", path: "customers", steps: "Clientes lista quem comprou ou se inscreveu. Para e-mails em massa, use Emails.", features: ["broadcasts", "digital_products", "courses", "mentoring"], keywords: ["cliente", "base", "lista"] },
  { task: "Enviar um e-mail para a base", path: "broadcasts/new", steps: "Emails → Novo: escolha o público, escreva e envie ou agende.", features: ["broadcasts"], keywords: ["email", "disparo", "newsletter", "campanha"] },
  { task: "Criar um produto digital", path: "products?tab=digital", steps: "Produtos → Produtos digitais → Novo: título, preço, arquivo de entrega e forma de pagamento.", features: ["digital_products"], keywords: ["produto", "ebook", "arquivo", "digital"] },
  { task: "Criar um curso", path: "products?tab=curso", steps: "Produtos → Cursos → Novo: depois monte módulos e aulas no editor do curso.", features: ["courses"], keywords: ["curso", "aula", "modulo"] },
  { task: "Criar uma mentoria", path: "products?tab=mentoria", steps: "Produtos → Mentorias → Novo. Conecte o Google Agenda para os alunos agendarem.", features: ["mentoring"], keywords: ["mentoria", "sessao"] },
  { task: "Cadastrar serviços que a IA agenda ou cobra", path: "products?tab=servico", steps: "Produtos → Serviços → Novo: nome, preço e duração.", features: [], keywords: ["servico", "agenda", "preco"] },
  { task: "Criar um cupom de desconto", path: "store/discounts", steps: "Cupons → Novo: código, % ou valor, validade, limite de usos e se vale para tudo ou um produto.", features: ["creator_store"], keywords: ["cupom", "desconto", "promocao"] },
  { task: "Oferecer um produto extra no checkout (order bump)", path: "products", steps: "Abra o produto ou curso → Ofertas no checkout e escolha o item extra e o preço.", features: ["digital_products", "courses", "mentoring"], keywords: ["order bump", "oferta", "extra", "checkout"] },
  { task: "Ver vendas e repasses", path: "finances", steps: "Financeiro mostra vendas, taxas e reembolsos por período.", features: ["digital_products", "courses", "mentoring", "chat_payments", "store"], keywords: ["venda", "financeiro", "faturamento", "receita"] },
  { task: "Editar a página (site), template e cores", path: "/editor/{org}", steps: "Minha página → Editar página: blocos, template, cores, textos e banners. Publique no fim.", features: ["creator_store"], keywords: ["site", "pagina", "template", "tema", "cores", "loja"] },
  { task: "Usar domínio próprio", path: "store/domain", steps: "Minha página → Domínio próprio: informe o domínio e configure o DNS indicado.", features: ["custom_domain"], keywords: ["dominio", "dns"] },
  { task: "Ver acessos da página", path: "store/analytics", steps: "Minha página → Analytics.", features: ["creator_store"], keywords: ["analytics", "visitas", "acessos"] },
  { task: "Conectar Google Agenda, pagamentos ou Stripe", path: "integrations", steps: "Configurações → Integrações: escolha a integração e conecte a conta.", features: [], keywords: ["integracao", "google", "agenda", "stripe", "asaas", "mercado pago", "pagamento"] },
  { task: "Conectar o Claude ou ChatGPT (MCP)", path: "integrations", steps: "Configurações → Integrações → Claude e ChatGPT: crie uma chave e cole no app.", features: ["api_mcp"], keywords: ["mcp", "claude", "chatgpt", "api"] },
  { task: "Convidar pessoas para a equipe", path: "team", steps: "Configurações → Equipe → Convidar: e-mail e papel (admin, atendente ou leitura).", features: [], keywords: ["equipe", "convidar", "usuario", "papel"] },
  { task: "Mudar de plano ou ver faturas", path: "billing", steps: "Configurações → Assinatura. Só o dono da conta altera o plano.", features: [], keywords: ["plano", "assinatura", "fatura", "cobranca"] },
  { task: "Ver consumo de IA e vídeo", path: "usage", steps: "Configurações → Uso: respostas de IA do mês e uso de vídeo.", features: [], keywords: ["uso", "consumo", "cota", "limite"] },
];

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The guide for this company: entries its plan unlocks, best matches for `topic` first. */
export function panelGuide(p: { orgSlug: string; features: readonly string[]; topic?: string }): { task: string; link: string; steps: string }[] {
  const available = PANEL_GUIDE.filter((e) => e.features.length === 0 || e.features.some((f) => p.features.includes(f)));
  const words = p.topic ? fold(p.topic).split(/\W+/).filter((w) => w.length > 2) : [];
  const score = (e: GuideEntry) => {
    const hay = fold(`${e.task} ${e.keywords.join(" ")}`);
    return words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0);
  };
  const ranked = words.length ? available.map((e) => ({ e, s: score(e) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.e) : [];
  const list = ranked.length ? ranked.slice(0, 5) : available;
  return list.map((e) => ({
    task: e.task,
    link: e.path.startsWith("/") ? e.path.replace("{org}", p.orgSlug) : `/${p.orgSlug}/${e.path}`,
    steps: e.steps,
  }));
}
