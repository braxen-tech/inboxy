import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { buildBraxenWhatsAppUrl } from "@/lib/braxen-contact";

/** Plain, readable layout for the privacy policy and terms of use. */
export function LegalPage({ title, updatedAt, children }: { title: string; updatedAt: string; children: ReactNode }) {
  const t = useTranslations("legal");
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 text-[15px] leading-7 text-neutral-800 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:my-3">
      <Link href="/" className="text-sm text-neutral-500 hover:underline">
        ← Inboxy
      </Link>
      <h1 className="mt-4 text-3xl font-semibold">{title}</h1>
      <p className="text-sm text-neutral-500">{t("updated", { date: updatedAt })}</p>
      {children}
      <h2>{t("contact")}</h2>
      <p>
        {t("contactLead")}{" "}
        <a className="underline" href={buildBraxenWhatsAppUrl(t("whatsappMessage"))}>
          {t("contactLink")}
        </a>
        .
      </p>
    </main>
  );
}
