"use client";

import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

const OPTIONS = [
  { locale: "pt", label: "PT", name: "Português" },
  { locale: "en", label: "EN", name: "English" },
] as const;

function saveLocale(locale: string) {
  document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; SameSite=Lax`;
}

/** PT/EN switch for the marketing pages: saves the choice in the NEXT_LOCALE cookie and re-renders. */
export function LangSwitch() {
  const current = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(locale: string) {
    if (locale === current) return;
    saveLocale(locale);
    startTransition(() => router.refresh());
  }

  return (
    <div className="lang" role="group" aria-label="Idioma / Language" aria-busy={pending}>
      {OPTIONS.map((o) => (
        <button
          key={o.locale}
          type="button"
          lang={o.locale}
          aria-label={o.name}
          aria-pressed={o.locale === current}
          className={o.locale === current ? "is-on" : undefined}
          onClick={() => choose(o.locale)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
