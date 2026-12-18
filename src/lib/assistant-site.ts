import { z } from "zod/v4";
import { SECTION_META, SECTION_ORDER, newSection, type SectionType, type StorePage } from "@/lib/store-page";
import type { PageAction } from "@/lib/store-page-editor";
import { contrastRatio, STORE_TEMPLATES, SITE_TEMPLATES, type StoreTheme } from "@/lib/store-theme";

/**
 * The changes the assistant can make to the store page, as editor actions on the draft (the same reducer the page
 * editor uses, so the result is exactly what clicking would produce). Nothing here deletes a section: hiding is
 * reversible; removing stays a click in the editor.
 */

const HEX = /^#[0-9a-f]{6}$/i;
const FONTS = ["geist", "bricolage", "inter", "poppins", "playfair", "mono"] as const;
const RADII = ["sm", "md", "lg", "full"] as const;

export const siteOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_template"), template: z.enum(SITE_TEMPLATES as [string, ...string[]]) }),
  z.object({
    op: z.literal("set_style"),
    primaryColor: z.string().regex(HEX).optional(),
    backgroundColor: z.string().regex(HEX).optional(),
    cardColor: z.string().regex(HEX).optional(),
    textColor: z.string().regex(HEX).optional(),
    colorScheme: z.enum(["light", "dark"]).optional(),
    fontFamily: z.enum(FONTS).optional(),
    borderRadius: z.enum(RADII).optional(),
  }),
  z.object({ op: z.literal("set_profile"), displayName: z.string().max(80).optional(), bio: z.string().max(300).optional() }),
  z.object({ op: z.literal("set_section_text"), sectionId: z.string().min(1).max(64), field: z.string().min(1).max(40), value: z.string().max(1500) }),
  z.object({ op: z.literal("set_section_hidden"), sectionId: z.string().min(1).max(64), hidden: z.boolean() }),
  z.object({ op: z.literal("move_section"), sectionId: z.string().min(1).max(64), toIndex: z.number().int().min(0).max(29) }),
  z.object({ op: z.literal("add_section"), sectionType: z.enum(SECTION_ORDER as [SectionType, ...SectionType[]]), atIndex: z.number().int().min(0).max(30).optional() }),
  z.object({ op: z.literal("set_guarantee"), text: z.string().max(300) }),
]);

export type SiteOperation = z.infer<typeof siteOperationSchema>;

export const siteOperationsSchema = z.array(siteOperationSchema).min(1).max(15);

/** Top-level text fields of a section the assistant may rewrite (headline, title, text, button label…). */
export function sectionTextFields(section: StorePage["sections"][number]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(section.props as Record<string, unknown>)) {
    if (typeof v === "string" && !/url$/i.test(k) && k !== "coverPosition") out[k] = v;
  }
  return out;
}

/** A compact view of the page for the model: style, profile and sections with their ids and editable texts. */
export function storePageOutline(page: StorePage) {
  return {
    template: page.theme.template,
    templates: STORE_TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description })),
    style: {
      colorScheme: page.theme.colorScheme,
      primaryColor: page.theme.primaryColor,
      backgroundColor: page.theme.backgroundColor,
      cardColor: page.theme.cardColor,
      textColor: page.theme.textColor,
      fontFamily: page.theme.fontFamily,
      borderRadius: page.theme.borderRadius,
    },
    profile: { displayName: page.profile.displayName, bio: page.profile.bio },
    guarantee: page.salesPage.guarantee,
    sections: page.sections.map((s, index) => ({
      index,
      id: s.id,
      type: s.type,
      label: SECTION_META[s.type].label,
      hidden: s.hidden,
      texts: sectionTextFields(s),
      ...("items" in s.props && Array.isArray(s.props.items) ? { itemCount: s.props.items.length } : {}),
    })),
    addableSections: SECTION_ORDER.map((t) => ({ type: t, label: SECTION_META[t].label, single: SECTION_META[t].single })),
  };
}

/** Turns the operations into editor actions, or explains in Portuguese why one cannot be applied. */
export function siteOperationsToActions(page: StorePage, ops: SiteOperation[]): { ok: true; actions: PageAction[] } | { ok: false; error: string } {
  const actions: PageAction[] = [];
  let current = page;
  const push = (a: PageAction, next: StorePage) => {
    actions.push(a);
    current = next;
  };
  for (const op of ops) {
    switch (op.op) {
      case "set_template": {
        const t = STORE_TEMPLATES.find((x) => x.id === op.template)!;
        // Same rule as the style panel: keep the accent color when it reads well on the new background.
        const keepAccent = contrastRatio(current.theme.primaryColor, t.theme.backgroundColor) >= 3;
        const theme: StoreTheme = { ...t.theme, primaryColor: keepAccent ? current.theme.primaryColor : t.theme.primaryColor, coverImageUrl: current.theme.coverImageUrl };
        push({ type: "setTheme", theme }, { ...current, theme });
        break;
      }
      case "set_style": {
        const patch = Object.fromEntries(Object.entries(op).filter(([k, v]) => k !== "op" && v !== undefined));
        const theme: StoreTheme = { ...current.theme, ...patch };
        push({ type: "setTheme", theme }, { ...current, theme });
        break;
      }
      case "set_profile": {
        const profile = { ...(op.displayName !== undefined ? { displayName: op.displayName.trim() } : {}), ...(op.bio !== undefined ? { bio: op.bio.trim() } : {}) };
        push({ type: "setProfile", profile }, { ...current, profile: { ...current.profile, ...profile } });
        break;
      }
      case "set_section_text": {
        const section = current.sections.find((s) => s.id === op.sectionId);
        if (!section) return { ok: false, error: `Não achei a seção ${op.sectionId} na página.` };
        if (!(op.field in sectionTextFields(section))) {
          return { ok: false, error: `A seção "${SECTION_META[section.type].label}" não tem o texto "${op.field}".` };
        }
        const props = { [op.field]: op.value.trim() };
        push(
          { type: "updateSection", id: section.id, patch: { props } },
          { ...current, sections: current.sections.map((s) => (s.id === section.id ? ({ ...s, props: { ...s.props, ...props } } as typeof s) : s)) },
        );
        break;
      }
      case "set_section_hidden": {
        const section = current.sections.find((s) => s.id === op.sectionId);
        if (!section) return { ok: false, error: `Não achei a seção ${op.sectionId} na página.` };
        if (section.hidden !== op.hidden) {
          push(
            { type: "toggleHidden", id: section.id },
            { ...current, sections: current.sections.map((s) => (s.id === section.id ? { ...s, hidden: op.hidden } : s)) },
          );
        }
        break;
      }
      case "move_section": {
        const from = current.sections.findIndex((s) => s.id === op.sectionId);
        if (from < 0) return { ok: false, error: `Não achei a seção ${op.sectionId} na página.` };
        const to = Math.min(op.toIndex, current.sections.length - 1);
        const sections = [...current.sections];
        const [moved] = sections.splice(from, 1);
        sections.splice(to, 0, moved!);
        push({ type: "move", from, to }, { ...current, sections });
        break;
      }
      case "add_section": {
        if (SECTION_META[op.sectionType].single && current.sections.some((s) => s.type === op.sectionType)) {
          return { ok: false, error: `A página já tem a seção "${SECTION_META[op.sectionType].label}", e ela só pode aparecer uma vez.` };
        }
        if (current.sections.length >= 30) return { ok: false, error: "A página já tem o máximo de 30 seções." };
        const section = newSection(op.sectionType);
        const index = Math.min(op.atIndex ?? current.sections.length, current.sections.length);
        const sections = [...current.sections];
        sections.splice(index, 0, section);
        push({ type: "add", sectionType: op.sectionType, index, section }, { ...current, sections });
        break;
      }
      case "set_guarantee":
        push({ type: "setGuarantee", text: op.text.trim() }, { ...current, salesPage: { ...current.salesPage, guarantee: op.text.trim() } });
        break;
    }
  }
  return { ok: true, actions };
}

const quote = (s: string, max = 80) => `"${s.length > max ? `${s.slice(0, max - 1)}…` : s}"`;

/** One line per operation for the confirmation card, in Portuguese. */
export function describeSiteOperations(page: StorePage, ops: SiteOperation[]): string[] {
  const label = (id: string) => {
    const s = page.sections.find((x) => x.id === id);
    return s ? `"${SECTION_META[s.type].label}"` : "(seção não encontrada)";
  };
  return ops.map((op) => {
    switch (op.op) {
      case "set_template":
        return `Trocar o modelo do site para ${STORE_TEMPLATES.find((t) => t.id === op.template)?.name ?? op.template}`;
      case "set_style": {
        const parts = [
          op.primaryColor && `cor de destaque ${op.primaryColor}`,
          op.backgroundColor && `fundo ${op.backgroundColor}`,
          op.cardColor && `cartões ${op.cardColor}`,
          op.textColor && `texto ${op.textColor}`,
          op.colorScheme && (op.colorScheme === "dark" ? "modo escuro" : "modo claro"),
          op.fontFamily && `fonte ${op.fontFamily}`,
          op.borderRadius && `cantos ${op.borderRadius}`,
        ].filter(Boolean);
        return `Mudar o estilo: ${parts.join(", ")}`;
      }
      case "set_profile":
        return [op.displayName !== undefined && `Nome na página: ${quote(op.displayName)}`, op.bio !== undefined && `Bio: ${quote(op.bio, 120)}`]
          .filter(Boolean)
          .join(" · ");
      case "set_section_text":
        return `Seção ${label(op.sectionId)}, ${op.field}: ${quote(op.value, 120)}`;
      case "set_section_hidden":
        return `${op.hidden ? "Esconder" : "Mostrar"} a seção ${label(op.sectionId)}`;
      case "move_section":
        return `Mover a seção ${label(op.sectionId)} para a posição ${op.toIndex + 1}`;
      case "add_section":
        return `Adicionar a seção "${SECTION_META[op.sectionType].label}"${op.atIndex !== undefined ? ` na posição ${op.atIndex + 1}` : " no fim"}`;
      case "set_guarantee":
        return `Garantia nas páginas de venda: ${quote(op.text, 120)}`;
    }
  });
}
