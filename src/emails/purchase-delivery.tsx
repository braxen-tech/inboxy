import { getTranslations } from "next-intl/server";
import { appUrl, type EmailLocale } from "./theme";
import { purchaseEmail, storeSaleEmail, type RenderedEmail } from "./builders";
import { EMAIL_STRINGS } from "./strings";

/**
 * Buyer e-mail after a payment: a digital product or a course. Subject, body and button come from the `purchaseEmail`
 * messages in the buyer's language. Server-only.
 */
export async function purchaseDeliveryEmail(o: {
  locale: EmailLocale;
  kind: "product" | "course";
  title: string;
  buyerName: string | null;
  accessUrl: string;
  hasAccount: boolean;
}): Promise<RenderedEmail> {
  const t = await getTranslations({ locale: o.locale, namespace: "purchaseEmail" });
  const s = EMAIL_STRINGS[o.locale];
  const product = o.kind === "product";
  const bold = (c: React.ReactNode) => <strong style={{ fontWeight: 600 }}>{c}</strong>;
  return purchaseEmail(t(product ? "productSubject" : "courseSubject", { title: o.title }), {
    locale: o.locale,
    heading: product ? s.purchaseHeading : s.enrollmentHeading,
    greeting: o.buyerName ? t("helloName", { name: o.buyerName }) : t("hello"),
    body: t.rich(product ? "productBody" : "courseBody", { title: o.title, b: bold }),
    accessUrl: o.accessUrl,
    accessLabel: o.hasAccount ? t("signIn") : t("createAccount"),
    createAccountNote: o.hasAccount ? null : t(product ? "productLink" : "courseLink"),
    preview: t(product ? "productSubject" : "courseSubject", { title: o.title }),
  });
}

/** New order in a creator's store, to the store owner (messages `purchaseEmail.sale*`). */
export async function storeSaleOwnerEmail(o: {
  locale: EmailLocale;
  orgSlug: string;
  items: string;
  amount: string | null;
}): Promise<RenderedEmail> {
  const t = await getTranslations({ locale: o.locale, namespace: "purchaseEmail" });
  const s = EMAIL_STRINGS[o.locale];
  return storeSaleEmail(`${t("saleSubject")}${o.amount ? ` — ${o.amount}` : ""}`, {
    locale: o.locale,
    title: s.saleHeading,
    intro: t("saleBody"),
    itemsLabel: t("items").replace(/:$/, ""),
    items: o.items || t("notInformed"),
    amountLabel: t("amount").replace(/:$/, ""),
    amount: o.amount,
    next: t("saleNext"),
    panelUrl: `${appUrl()}/${o.orgSlug}/finances`,
    panelLabel: s.openPanel,
  });
}
