"use client";
import { useTranslations } from "next-intl";

import { useState } from "react";
import { Hero3D } from "@/components/store/site/hero-3d";
import { STORE_TEMPLATES } from "@/lib/store-theme";

/**
 * /creators: the site templates, switchable live. The 3D piece behind the frame is the same one the
 * creator's site uses (desktop only, never with reduced motion).
 */
export function CreatorTemplatesDemo() {
  const t = useTranslations("templatesDemo");
  const [active, setActive] = useState(STORE_TEMPLATES[0]!.id);
  const tpl = STORE_TEMPLATES.find((t) => t.id === active) ?? STORE_TEMPLATES[0]!;

  return (
    <section className="tpl" id="templates" aria-label="Templates do site">
      <div className="steps__head">
        <h2>{t.rich("title", { br: () => <br /> })}</h2>
        <span className="label">{STORE_TEMPLATES.length} templates</span>
      </div>
      <p className="tpl__lead">
        {t.rich("lead", { b: (c) => <b>{c}</b> })}
      </p>

      <div className="tpl__tabs" role="tablist" aria-label="Templates">
        {STORE_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === active}
            className={t.id === active ? "is-active" : undefined}
            onClick={() => setActive(t.id)}
          >
            <i style={{ background: t.theme.primaryColor }} aria-hidden="true" />
            {t.name}
          </button>
        ))}
      </div>

      <div className="tpl__stage">
        <div className="tpl__3d" aria-hidden="true">
          <Hero3D key={tpl.id} template={tpl.theme.template} color={tpl.theme.primaryColor} />
        </div>
        <div className="tpl__frame" role="tabpanel" aria-label={t("template", { name: tpl.name })}>
          <div className="tpl__bar" aria-hidden="true"><span /><span /><span /><em>/s/seunome</em></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={tpl.id} src={tpl.previewDesktop} alt={t("preview", { name: tpl.name })} />
        </div>
        <p className="tpl__desc">{tpl.description}</p>
      </div>
    </section>
  );
}
