import { z } from "zod/v4";
import { editStorePageDraft, loadStorePageDraft, publishStorePageFor } from "@/application/services/store-page-draft";
import { describeSiteOperations, siteOperationsSchema, siteOperationsToActions, storePageOutline } from "@/lib/assistant-site";
import { defineSkill, expectOk, SkillError, type AssistantContext } from "./skill";

/**
 * The store page (site). Changes go to the draft, exactly like the page editor; visitors only see them after
 * publish_store_page. The editor, when open, reloads the draft after a change.
 */

async function draft(ctx: AssistantContext) {
  const loaded = await loadStorePageDraft(ctx.db, ctx.actor.orgId);
  if (!loaded) throw new SkillError("Empresa não encontrada.");
  return loaded;
}

export const getStorePage = defineSkill({
  name: "get_store_page",
  description:
    "Reads the store page draft: template and available templates, colors and font, name and bio, and each section with its id, position, hidden flag and editable texts. Call it before edit_store_page.",
  kind: "read",
  permission: "org.manage",
  features: ["creator_store"],
  input: z.object({}),
  async execute(ctx) {
    const { data: org } = await ctx.db.from("organizations").select("store_page_published_at, store_enabled").eq("id", ctx.actor.orgId).single();
    const loaded = await draft(ctx);
    return {
      ...storePageOutline(loaded.page),
      publishedAt: (org?.store_page_published_at as string | null) ?? null,
      storeOnline: Boolean(org?.store_enabled),
      editorLink: `/editor/${ctx.actor.orgSlug}`,
      publicLink: `/s/${ctx.actor.orgSlug}`,
    };
  },
});

export const editStorePage = defineSkill({
  name: "edit_store_page",
  description:
    "Changes the store page draft in one go: template, colors/font/corners, name and bio, a section's text (field names from get_store_page `texts`), hide/show, move or add a section, sales-page guarantee. Use section ids from get_store_page. Visitors see it only after publish_store_page.",
  kind: "write",
  permission: "org.manage",
  features: ["creator_store"],
  input: z.object({ operations: siteOperationsSchema }),
  async execute(ctx, { operations }) {
    const loaded = await draft(ctx);
    const mapped = siteOperationsToActions(loaded.page, operations);
    if (!mapped.ok) throw new SkillError(mapped.error);
    await expectOk(await editStorePageDraft(ctx.db, ctx.actor.orgId, mapped.actions), "editorErrors");
    return { ok: true, savedAsDraft: true, editorLink: `/editor/${ctx.actor.orgSlug}`, note: "Saved to the draft. Offer to publish." };
  },
  async confirmation(ctx, { operations }) {
    const loaded = await draft(ctx);
    return {
      title: "Alterar a página da loja (rascunho)",
      details: [...describeSiteOperations(loaded.page, operations), "Os visitantes só veem depois que você publicar."],
    };
  },
});

export const publishStorePage = defineSkill({
  name: "publish_store_page",
  description: "Publishes the store page draft: visitors start seeing it now.",
  kind: "write",
  permission: "org.manage",
  features: ["creator_store"],
  input: z.object({}),
  async execute(ctx) {
    const loaded = await draft(ctx);
    const r = await expectOk(await publishStorePageFor(ctx.db, { id: ctx.actor.orgId, slug: loaded.slug }, loaded.page), "editorErrors");
    return { ok: true, publishedAt: r.publishedAt, publicLink: `/s/${ctx.actor.orgSlug}` };
  },
  confirmation() {
    return { title: "Publicar a página da loja", details: ["O rascunho atual passa a ser a página que os visitantes veem."] };
  },
});
