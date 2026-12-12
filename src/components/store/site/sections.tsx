import { useTranslations } from "next-intl";
import type { StoreSections } from "@/lib/store-sections";

/** Text sections shared by the home and the sales pages. Each renders nothing when the creator left it empty. */

export function SectionTitle({
  eyebrow,
  title,
  id,
  edit,
}: {
  eyebrow: string;
  title: string;
  id?: string;
  /** Editor preview: data attributes that make the title editable in place. */
  edit?: Record<string, string>;
}) {
  return (
    <div className="cs-head" id={id}>
      <span className="cs-eyebrow cs-reveal">{eyebrow}</span>
      <h2 className="cs-title cs-split" {...edit}>
        {title}
      </h2>
    </div>
  );
}

export function AboutSection({
  about,
  displayName,
  photoUrl,
}: {
  about: StoreSections["about"];
  displayName: string;
  photoUrl: string | null;
}) {
  const t = useTranslations("storeSite");
  const text = about.text;
  if (!text) return null;
  return (
    <section className="cs-section cs-about" id="sobre">
      <div className="cs-about__photo cs-wipe">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt={displayName} loading="lazy" />
        ) : (
          <div className="cs-about__initial" aria-hidden>
            {displayName.slice(0, 1)}
          </div>
        )}
      </div>
      <div className="cs-about__text">
        <span className="cs-eyebrow cs-reveal">{t("aboutEyebrow")}</span>
        <h2 className="cs-title cs-split">{about.title || displayName}</h2>
        {text.split(/\n{2,}/).map((p, i) => (
          <p key={i} className="cs-reveal">
            {p}
          </p>
        ))}
      </div>
    </section>
  );
}

export function TestimonialsSection({ items }: { items: StoreSections["testimonials"] }) {
  const t = useTranslations("storeSite");
  if (!items.length) return null;
  return (
    <section className="cs-section" id="depoimentos">
      <SectionTitle eyebrow={t("testimonialsEyebrow")} title={t("testimonialsTitle")} />
      <div className="cs-quotes">
        {items.map((t, i) => (
          <figure key={i} className="cs-quote cs-reveal">
            <blockquote>“{t.text}”</blockquote>
            <figcaption>
              <strong>{t.name}</strong>
              {t.role && <span>{t.role}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function FaqSection({ items }: { items: StoreSections["faq"] }) {
  const t = useTranslations("storeSite");
  if (!items.length) return null;
  return (
    <section className="cs-section cs-faq" id="perguntas">
      <SectionTitle eyebrow={t("faqEyebrow")} title={t("faqTitle")} />
      <div className="cs-faq__list">
        {items.map((f, i) => (
          <details key={i} className="cs-faq__item cs-reveal">
            <summary>
              <span className="cs-faq__q">{f.question}</span>
              <span className="cs-faq__icon" aria-hidden>+</span>
            </summary>
            <p>{f.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function Marquee({ words }: { words: string[] }) {
  if (!words.length) return null;
  const row = [...words, ...words, ...words, ...words].slice(0, Math.max(8, words.length * 2));
  return (
    <div className="cs-marquee" aria-hidden>
      <div className="cs-marquee__track">
        {[...row, ...row].map((w, i) => (
          <span key={i}>
            {w}
            <i>✦</i>
          </span>
        ))}
      </div>
    </div>
  );
}
