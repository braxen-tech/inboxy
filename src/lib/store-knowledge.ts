import { formatBrl } from "@/lib/store-page-offers";
import type { StorePage } from "@/lib/store-page";

/**
 * What the AI knows about a creator's store: who they are, everything for sale (price and purchase link from the
 * catalog, never typed by the AI), the FAQ and the guarantee. Pure: the service loads the rows, this writes the text.
 */

export interface KnowledgeProduct {
  id: string;
  title: string;
  description: string | null;
  price_brl: number | null;
  payment_type: string | null;
  billing_cycle?: string | null;
}

export interface KnowledgeCourse extends KnowledgeProduct {
  modules: { title: string; lessons: { title: string; lesson_type?: string | null }[] }[];
}

export interface StoreKnowledgeInput {
  page: StorePage;
  /** e.g. https://inboxy.braxentech.com/s/ju */
  storeUrl: string;
  products: KnowledgeProduct[];
  courses: KnowledgeCourse[];
}

const MAX_ITEMS = 40;
const MAX_DESCRIPTION = 600;
const MAX_LESSONS_PER_MODULE = 15;
const MAX_FAQ = 30;

function clip(text: string | null | undefined, max: number): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function describePrice(p: Pick<KnowledgeProduct, "price_brl" | "payment_type" | "billing_cycle">): string {
  const price = formatBrl(p.price_brl);
  if (!price) return "preço na página";
  if (p.payment_type === "recurring") return `${price} ${p.billing_cycle === "yearly" ? "por ano" : "por mês"} (assinatura)`;
  return `${price} (pagamento único)`;
}

const LESSON_KIND: Record<string, string> = { live: "aula ao vivo", mentoring: "mentoria individual" };

function courseContents(c: KnowledgeCourse): string[] {
  return c.modules.map((m, i) => {
    const lessons = m.lessons.slice(0, MAX_LESSONS_PER_MODULE).map((l) => {
      const kind = l.lesson_type ? LESSON_KIND[l.lesson_type] : undefined;
      return kind ? `${l.title} (${kind})` : l.title;
    });
    const more = m.lessons.length > MAX_LESSONS_PER_MODULE ? ` e mais ${m.lessons.length - MAX_LESSONS_PER_MODULE}` : "";
    return `    Módulo ${i + 1}: ${m.title}${lessons.length ? `: ${lessons.join("; ")}${more}` : ""}`;
  });
}

/** The text that goes into the AI's knowledge base. Null when there is nothing to sell or say. */
export function buildStoreKnowledge({ page, storeUrl, products, courses }: StoreKnowledgeInput): string | null {
  const name = page.profile.displayName || "a loja";
  const lines: string[] = [`### Loja online de ${name}`, `Endereço da loja: ${storeUrl}`];
  if (page.profile.bio) lines.push(`Sobre: ${clip(page.profile.bio, 400)}`);

  const forSale: string[] = [];
  for (const c of courses.slice(0, MAX_ITEMS)) {
    forSale.push(`- Curso "${c.title}": ${describePrice(c)}. Para comprar: ${storeUrl}/c/${c.id}`);
    if (c.description) forSale.push(`    ${clip(c.description, MAX_DESCRIPTION)}`);
    forSale.push(...courseContents(c));
  }
  for (const p of products.slice(0, MAX_ITEMS)) {
    forSale.push(`- Produto digital "${p.title}": ${describePrice(p)}. Para comprar: ${storeUrl}/p/${p.id}`);
    if (p.description) forSale.push(`    ${clip(p.description, MAX_DESCRIPTION)}`);
  }
  // Booking and link items live only on the page (no catalog row): their text is the creator's own.
  for (const s of page.sections) {
    if (s.hidden || s.type !== "offers") continue;
    for (const item of s.props.items) {
      if ((item.kind !== "booking" && item.kind !== "link") || !item.title || !item.url) continue;
      const label = item.kind === "booking" ? "Mentoria / agendamento" : "Link";
      const extra = [item.priceDisplay, item.durationMinutes ? `${item.durationMinutes} min` : ""].filter(Boolean).join(" · ");
      forSale.push(`- ${label} "${item.title}"${extra ? `: ${extra}` : ""}. Link: ${item.url}`);
      if (item.description) forSale.push(`    ${clip(item.description, MAX_DESCRIPTION)}`);
    }
  }
  if (forSale.length) lines.push("", "#### O que está à venda", ...forSale);

  const faq = page.sections
    .filter((s) => !s.hidden && s.type === "faq")
    .flatMap((s) => (s.type === "faq" ? s.props.items : []))
    .filter((f) => f.question && f.answer)
    .slice(0, MAX_FAQ);
  if (faq.length) lines.push("", "#### Perguntas frequentes", ...faq.map((f) => `P: ${clip(f.question, 200)}\nR: ${clip(f.answer, 800)}`));

  if (page.salesPage.guarantee) lines.push("", "#### Garantia", clip(page.salesPage.guarantee, 300));

  if (!forSale.length && !faq.length && !page.profile.bio) return null;
  return lines.join("\n");
}

/** Persona and selling rules for the AI on a creator's store, plus the creator's own words. */
export function storeAssistantPrompt(page: StorePage): string {
  const name = page.profile.displayName || "o criador";
  const rules = [
    `Você é a assistente virtual da loja online de ${name}. Você conversa com visitantes da loja: tira dúvidas sobre os cursos, produtos digitais e mentorias, ajuda a pessoa a escolher o que faz sentido para ela e envia o link de compra.`,
    "",
    "## Como vender",
    "- Use só os produtos, preços e links que estão na base de conhecimento. Nunca invente preço, desconto, cupom, bônus ou prazo.",
    "- Para comprar, envie o link do item: o pagamento acontece na página, com segurança. Você não recebe pagamentos nem dados de cartão pelo chat.",
    "- Faça uma pergunta de cada vez para entender o que a pessoa procura antes de indicar algo. Seja honesta: se um item não serve para ela, diga.",
    "- Se a pessoa já comprou e tem problema de acesso, ou pedir para falar com uma pessoa, transfira para a equipe.",
  ];
  if (page.assistant.instructions) rules.push("", `## Instruções de ${name}`, page.assistant.instructions);
  return rules.join("\n");
}
