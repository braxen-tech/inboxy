import type { Storefront } from "@/application/services/storefront";
import { CreatorSiteShell } from "./creator-site-shell";
import { Hero3D } from "./hero-3d";
import { OfferCard } from "./offer-card";
import { AboutSection, FaqSection, Marquee, SectionTitle, TestimonialsSection } from "./sections";
import { StoreBanner } from "@/components/store/store-banner";

/** The creator's home: hero, offers (layout per template), about, testimonials, FAQ and a closing call. */
export function CreatorHome({ store, cancelled }: { store: Storefront; cancelled?: boolean }) {
  const { theme, sections, offers, org, displayName } = store;
  const headline = sections.headline || displayName;
  const nav = [
    ...(offers.length ? [{ href: "#ofertas", label: "Produtos" }] : []),
    ...(sections.about.text ? [{ href: "#sobre", label: "Sobre" }] : []),
    ...(sections.testimonials.length ? [{ href: "#depoimentos", label: "Depoimentos" }] : []),
    ...(sections.faq.length ? [{ href: "#perguntas", label: "Dúvidas" }] : []),
  ];

  const wrap =
    theme.template === "noite"
      ? { outer: "cs-hscroll", track: "cs-hscroll__track", card: "cs-card cs-card--glass" }
      : theme.template === "estudio"
        ? { outer: "cs-stack", track: "cs-stack__list", card: "cs-card cs-stack__card" }
        : { outer: "cs-editorial-list", track: "cs-editorial-list__track", card: "cs-card cs-card--row cs-reveal" };

  return (
    <CreatorSiteShell
      theme={theme}
      orgSlug={org.slug}
      displayName={displayName}
      photoUrl={store.photoUrl}
      nav={nav}
      cta={offers.length ? { href: "#ofertas", label: "Ver produtos" } : undefined}
      socialLinks={store.socialLinks}
      chatWidgetKey={store.chatWidgetKey}
      banner={
        store.banner ? (
          <StoreBanner banner={store.banner} orgSlug={org.slug} discountPromoCodeId={store.bannerPromoCodeId} />
        ) : null
      }
    >
      {cancelled && (
        <div className="cs-notice" role="status">
          O pagamento não foi concluído. Quando quiser, é só tentar de novo.
        </div>
      )}

      <section className="cs-hero">
        <Hero3D template={theme.template} color={theme.primaryColor} withPhoto={!!store.photoUrl} />
        <div className="cs-hero__art" aria-hidden />
        <div className="cs-hero__inner">
          <span className="cs-eyebrow" data-rise>
            @{org.slug}
          </span>
          <h1 className="cs-hero__title cs-split">{headline}</h1>
          {store.bio && (
            <p className="cs-hero__lead" data-rise>
              {store.bio}
            </p>
          )}
          <div className="cs-hero__actions" data-rise>
            {offers.length > 0 && (
              <a href="#ofertas" className="cs-btn cs-btn--primary cs-btn--lg">
                Ver produtos <span className="cs-btn__arrow" aria-hidden>↓</span>
              </a>
            )}
            {sections.about.text && (
              <a href="#sobre" className="cs-btn cs-btn--ghost cs-btn--lg">
                Conhecer {displayName.split(" ")[0]}
              </a>
            )}
          </div>
        </div>
        {store.photoUrl && (
          <div className="cs-hero__portrait" data-speed="0.12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={store.photoUrl} alt={displayName} />
          </div>
        )}
      </section>

      <Marquee words={offers.map((o) => o.title ?? "").filter(Boolean).slice(0, 8)} />

      {offers.length > 0 ? (
        <section className="cs-section cs-offers" id="ofertas">
          <SectionTitle eyebrow={`${offers.length} ${offers.length === 1 ? "oferta" : "ofertas"}`} title="Escolha o seu próximo passo." />
          <div className={wrap.outer}>
            <div className={wrap.track}>
              {offers.map((o, i) => (
                <OfferCard key={o.id} offer={o} orgSlug={org.slug} index={i} className={wrap.card} promoCodeId={store.bannerPromoCodeId} />
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section className="cs-section cs-empty">
          <p className="cs-reveal">Novidades em breve.</p>
        </section>
      )}

      <AboutSection about={sections.about} displayName={displayName} photoUrl={store.photoUrl} />
      <TestimonialsSection items={sections.testimonials} />
      <FaqSection items={sections.faq} />

      {offers.length > 0 && (
        <section className="cs-section cs-closing">
          <p className="cs-closing__word cs-split">Bora?</p>
          <a href="#ofertas" className="cs-btn cs-btn--primary cs-btn--lg cs-reveal">
            Ver produtos <span className="cs-btn__arrow" aria-hidden>↑</span>
          </a>
        </section>
      )}
    </CreatorSiteShell>
  );
}
