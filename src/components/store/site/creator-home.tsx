import { Suspense, type ReactNode } from "react";
import { parseHighlight, ratingSummary } from "@/lib/store-conversion";
import { StickyOfferBar } from "./sticky-offer-bar";
import { useLocale, useTranslations } from "next-intl";
import type { Storefront } from "@/application/services/storefront";
import type { StoreOffer } from "@/lib/store-page-offers";
import { TEMPLATE_TRAITS } from "@/lib/store-theme";
import { videoEmbedUrl, type SectionOf, type StorePageSection } from "@/lib/store-page";
import { CancelledNotice } from "./cancelled-notice";
import { CreatorSiteShell } from "./creator-site-shell";
import { EmailCaptureForm } from "./email-capture-form";
import { OfferCard } from "./offer-card";
import { Marquee, SectionTitle } from "./sections";
import { StoreBanner } from "@/components/store/store-banner";

/**
 * The creator's home: the page's sections in order. With `edit` (editor preview) every section and short text
 * carries data attributes the editor uses to select and edit in place, and empty sections show a hint instead of
 * disappearing, so the creator can click them.
 */
export function CreatorHome({ store, edit = false }: { store: Storefront; edit?: boolean }) {
  const t = useTranslations("storeSite");
  const { theme, page, org, displayName } = store;
  const visible = page.sections.filter((s) => !s.hidden);

  // Anchors: the first section of a type gets the short id (#ofertas), the others a numbered one.
  const anchors = new Map<string, string>();
  const used = new Set<string>();
  const ANCHOR: Partial<Record<StorePageSection["type"], string>> = {
    offers: "ofertas",
    about: "sobre",
    testimonials: "depoimentos",
    faq: "perguntas",
    video: "video",
    links: "links",
    email_capture: "novidades",
  };
  for (const s of visible) {
    const baseId = ANCHOR[s.type];
    if (!baseId) continue;
    const id = used.has(baseId) ? `${baseId}-${s.id.slice(0, 6)}` : baseId;
    used.add(baseId);
    anchors.set(s.id, id);
  }
  const firstOffers = visible.find((s) => s.type === "offers");
  const offersAnchor = firstOffers ? `#${anchors.get(firstOffers.id)}` : undefined;
  const hasOffers = store.offers.length > 0;

  const NAV_LABEL: Partial<Record<StorePageSection["type"], string>> = {
    offers: t("navProducts"),
    about: t("navAbout"),
    testimonials: t("navTestimonials"),
    faq: t("navFaq"),
  };
  const nav = visible
    .filter((s) => NAV_LABEL[s.type] && anchors.get(s.id) === ANCHOR[s.type] && hasContent(s, store))
    .map((s) => ({ href: `#${anchors.get(s.id)}`, label: NAV_LABEL[s.type]! }));

  const ctx: Ctx = { store, edit, anchors, offersAnchor, t };

  return (
    <CreatorSiteShell
      theme={theme}
      orgSlug={org.slug}
      homeHref={org.base === "" ? "/" : org.base}
      displayName={displayName}
      photoUrl={store.photoUrl}
      nav={nav}
      cta={hasOffers && offersAnchor ? { href: offersAnchor, label: t("seeProducts") } : undefined}
      socialLinks={store.socialLinks}
      chatWidgetKey={edit ? null : store.chatWidgetKey}
      assistant={edit ? null : store.assistant}
      still={edit}
      banner={
        store.banner ? (
          <StoreBanner banner={store.banner} orgSlug={org.slug} discountPromoCodeId={store.bannerPromoCodeId} />
        ) : null
      }
    >
      {!edit && (
        <Suspense fallback={null}>
          <CancelledNotice />
        </Suspense>
      )}
      {!edit && hasOffers && offersAnchor && !TEMPLATE_TRAITS[theme.template].bio && <StickyOfferBar offers={store.offers} href={offersAnchor} />}
      {visible.map((s) => (
        <Section key={s.id} section={s} ctx={ctx} />
      ))}
      {edit && visible.length === 0 && (
        <section className="cs-section cs-empty">
          <p>{t("emptyPage")}</p>
        </section>
      )}
    </CreatorSiteShell>
  );
}

interface Ctx {
  store: Storefront;
  edit: boolean;
  anchors: Map<string, string>;
  offersAnchor?: string;
  t: ReturnType<typeof useTranslations<"storeSite">>;
}

function hasContent(s: StorePageSection, store: Storefront): boolean {
  switch (s.type) {
    case "offers":
      return (store.offersBySection[s.id] ?? []).length > 0;
    case "about":
      return !!s.props.text;
    case "testimonials":
    case "faq":
      return s.props.items.length > 0;
    default:
      return true;
  }
}

/** Data attributes for a text the creator can edit directly on the preview. */
function field(ctx: Ctx, sectionId: string, path: string): Record<string, string> {
  return ctx.edit ? { "data-edit-section": sectionId, "data-edit-field": path } : {};
}

function Hint({ ctx, children }: { ctx: Ctx; children: ReactNode }) {
  return ctx.edit ? <p className="cs-edit-hint">{children}</p> : null;
}

function Section({ section, ctx }: { section: StorePageSection; ctx: Ctx }) {
  const ts = useTranslations("sectionMeta");
  const body = renderSection(section, ctx);
  if (!body) return null;
  if (!ctx.edit) return body;
  return (
    <div className="cs-edit-wrap" data-section-id={section.id} data-section-label={ts(`label_${section.type}`)}>
      {body}
    </div>
  );
}

function renderSection(s: StorePageSection, ctx: Ctx): ReactNode {
  switch (s.type) {
    case "hero":
      return <HeroSection s={s} ctx={ctx} />;
    case "offers":
      return <OffersSection s={s} ctx={ctx} />;
    case "about":
      return <AboutBlock s={s} ctx={ctx} />;
    case "testimonials":
      return <TestimonialsBlock s={s} ctx={ctx} />;
    case "faq":
      return <FaqBlock s={s} ctx={ctx} />;
    case "video":
      return <VideoBlock s={s} ctx={ctx} />;
    case "links":
      return <LinksBlock s={s} ctx={ctx} />;
    case "cta":
      return <CtaBlock s={s} ctx={ctx} />;
    case "email_capture":
      return <CaptureBlock s={s} ctx={ctx} />;
  }
}

/** Real proof next to the main button: average of the creator's star ratings (3+) and the guarantee, if any. */
function HeroProof({ ctx }: { ctx: Ctx }) {
  const locale = useLocale();
  const { store } = ctx;
  const ratings = store.page.sections
    .filter((x): x is SectionOf<"testimonials"> => x.type === "testimonials" && !x.hidden)
    .flatMap((x) => x.props.items);
  const summary = ratingSummary(ratings);
  const guarantee = store.page.salesPage.guarantee.trim();
  if (!summary && !guarantee) return null;
  return (
    <ul className="cs-hero__proof" data-rise>
      {summary && (
        <li>
          <span className="cs-hero__stars" aria-hidden>
            ★★★★★
          </span>
          {ctx.t("ratingSummary", { average: summary.average.toLocaleString(locale, { minimumFractionDigits: 1 }), count: summary.count })}
        </li>
      )}
      {guarantee && (
        <li title={guarantee}>
          <span aria-hidden>✓</span> {ctx.t("guaranteeIncluded")}
        </li>
      )}
    </ul>
  );
}

const OBJECT_POSITION = { top: "50% 18%", center: "50% 50%", bottom: "50% 82%" } as const;

/**
 * The hero has three layouts and two image slots (the creator's photo and an optional cover):
 * split = text beside the cover (or the photo); centered = avatar under a cover banner; cover = image fills the hero.
 */
function HeroSection({ s, ctx }: { s: SectionOf<"hero">; ctx: Ctx }) {
  const t = useTranslations("creatorHome");
  const { store } = ctx;
  const about = store.page.sections.find((x) => x.type === "about" && !x.hidden) as SectionOf<"about"> | undefined;
  const headline = s.props.headline || store.displayName;
  const cover = s.props.coverUrl;
  const objectPosition = OBJECT_POSITION[s.props.coverPosition ?? "center"];
  const cutout = s.props.cutoutUrl;
  // Without its image a layout falls back to the closest one on the public page (the editor shows a hint).
  // A link-in-bio page always opens with the photo and name centered, whatever layout the hero had.
  const variant = TEMPLATE_TRAITS[store.theme.template].bio
    ? "centered"
    : s.variant === "cover" && !cover && !ctx.edit ? "centered" : s.variant === "cutout" && !cutout && !ctx.edit ? "split" : s.variant;
  const sideImage = cover ?? store.photoUrl;

  const inner = (
    <div className="cs-hero__inner">
      {variant === "centered" && store.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={store.photoUrl} alt={store.displayName} className="cs-hero__avatar" />
      )}
      <span className="cs-eyebrow" data-rise>
        @{store.org.slug}
      </span>
      <h1 className="cs-hero__title cs-split" {...field(ctx, s.id, "headline")}>
        {ctx.edit
          ? headline
          : parseHighlight(headline).map((p, i) =>
              p.mark ? (
                <em key={i} className="cs-hand">
                  {p.text}
                  <svg className="cs-hand__line" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden>
                    <path d="M3 13 C 45 5, 95 17, 140 9 S 190 8, 197 11" pathLength={1} />
                  </svg>
                </em>
              ) : (
                p.text
              ),
            )}
      </h1>
      {store.bio && (
        <p className="cs-hero__lead" data-rise>
          {store.bio}
        </p>
      )}
      <div className="cs-hero__actions" data-rise>
        {store.offers.length > 0 && ctx.offersAnchor && (
          <a href={ctx.offersAnchor} className="cs-btn cs-btn--primary cs-btn--lg">
            {t("viewProducts")} <span className="cs-btn__arrow" aria-hidden>↓</span>
          </a>
        )}
        {about?.props.text && (
          <a href={`#${ctx.anchors.get(about.id)}`} className="cs-btn cs-btn--ghost cs-btn--lg">
            {t("meet", { name: store.displayName.split(" ")[0] ?? store.displayName })}
          </a>
        )}
      </div>
      <HeroProof ctx={ctx} />
      {variant === "cover" && !cover && <Hint ctx={ctx}>{ctx.t("hintCover")}</Hint>}
      {variant === "cutout" && !cutout && <Hint ctx={ctx}>{ctx.t("hintCutout")}</Hint>}
    </div>
  );

  if (variant === "cover") {
    return (
      <section className={`cs-hero cs-hero--cover${cover ? "" : " cs-hero--nocover"}`}>
        {cover && (
          <div className="cs-hero__cover" data-speed="-0.08">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover} alt="" style={{ objectPosition }} fetchPriority="high" />
          </div>
        )}
        {inner}
      </section>
    );
  }

  if (variant === "cutout") {
    return (
      <section className="cs-hero cs-hero--cutout">
        <div className="cs-hero__art" aria-hidden />
        {inner}
        <div className="cs-hero__figure">
          <div className="cs-hero__backdrop" aria-hidden />
          {cutout && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cutout} alt={store.displayName} className="cs-hero__cutout" fetchPriority="high" />
          )}
        </div>
      </section>
    );
  }

  if (variant === "centered") {
    return (
      <section className={`cs-hero cs-hero--centered${cover ? " cs-hero--banner" : ""}`}>
        {cover && (
          <div className="cs-hero__banner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover} alt="" style={{ objectPosition }} fetchPriority="high" />
          </div>
        )}
        <div className="cs-hero__art" aria-hidden />
        {inner}
      </section>
    );
  }

  return (
    <section className="cs-hero">
      <div className="cs-hero__art" aria-hidden />
      {inner}
      {sideImage && (
        <div className="cs-hero__portrait" data-speed="0.12">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sideImage} alt={cover ? "" : store.displayName} style={cover ? { objectPosition } : undefined} fetchPriority="high" />
        </div>
      )}
    </section>
  );
}

function OffersSection({ s, ctx }: { s: SectionOf<"offers">; ctx: Ctx }) {
  const { store } = ctx;
  const offers: StoreOffer[] = store.offersBySection[s.id] ?? [];
  const id = ctx.anchors.get(s.id);
  const isFirst = ctx.offersAnchor === `#${id}`;
  if (!offers.length) {
    if (ctx.edit)
      return (
        <section className="cs-section cs-empty" id={id}>
          <p>{ctx.t("hintNoOffers")}</p>
        </section>
      );
    return isFirst ? (
      <section className="cs-section cs-empty" id={id}>
        <p className="cs-reveal">{ctx.t("comingSoon")}</p>
      </section>
    ) : null;
  }

  const traits = TEMPLATE_TRAITS[store.theme.template];
  const variant = s.variant === "auto" ? traits.offers : s.variant;
  const WRAP: Record<typeof variant, { outer: string; track: string; card: string }> = {
    grid: { outer: "cs-grid", track: "cs-grid__track", card: "cs-card cs-reveal" },
    carousel: { outer: "cs-hscroll", track: "cs-hscroll__track", card: "cs-card cs-card--glass" },
    stack: { outer: "cs-stack", track: "cs-stack__list", card: "cs-card cs-stack__card" },
    list: { outer: "cs-editorial-list", track: "cs-editorial-list__track", card: "cs-card cs-card--row cs-reveal" },
    index: { outer: "cs-index", track: "cs-index__list", card: "cs-card cs-card--index cs-reveal" },
    rows: { outer: "cs-rows", track: "cs-rows__list", card: "cs-card cs-card--window cs-reveal" },
    links: { outer: "cs-linkstack", track: "cs-linkstack__list", card: "cs-card cs-card--link cs-reveal" },
  };
  const wrap = WRAP[variant];

  return (
    <>
      {isFirst && traits.marquee && <Marquee words={offers.map((o) => o.title ?? "").filter(Boolean).slice(0, 8)} />}
      <section className="cs-section cs-offers" id={id}>
        <SectionTitle
          eyebrow={ctx.t("offersCount", { count: offers.length })}
          title={s.props.title || ctx.t("offersTitle")}
          edit={field(ctx, s.id, "title")}
        />
        <div className={wrap.outer}>
          <div className={wrap.track}>
            {offers.map((o, i) => (
              <OfferCard
                key={o.id}
                offer={o}
                orgSlug={store.org.slug}
                base={store.org.base}
                index={i}
                className={`${wrap.card}${o.highlight ? " cs-card--highlight" : ""}`}
                badge={o.highlight ? ctx.t("bestChoice") : undefined}
                promoCodeId={store.bannerPromoCodeId}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function AboutBlock({ s, ctx }: { s: SectionOf<"about">; ctx: Ctx }) {
  const { store } = ctx;
  const text = s.props.text;
  if (!text && !ctx.edit) return null;
  const photo = s.props.photoUrl ?? store.photoUrl;
  return (
    <section className="cs-section cs-about" id={ctx.anchors.get(s.id)}>
      <div className="cs-about__photo cs-wipe">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={store.displayName} loading="lazy" />
        ) : (
          <div className="cs-about__initial" aria-hidden>
            {store.displayName.slice(0, 1)}
          </div>
        )}
      </div>
      <div className="cs-about__text">
        <span className="cs-eyebrow cs-reveal">{ctx.t("aboutEyebrow")}</span>
        <h2 className="cs-title cs-split" {...field(ctx, s.id, "title")}>
          {s.props.title || store.displayName}
        </h2>
        {text ? (
          text.split(/\n{2,}/).map((p, i) => (
            <p key={i} className="cs-reveal">
              {p}
            </p>
          ))
        ) : (
          <Hint ctx={ctx}>{ctx.t("hintAbout")}</Hint>
        )}
      </div>
    </section>
  );
}

function Stars({ n }: { n: number }) {
  const t = useTranslations("storeSite");
  if (!n) return null;
  return (
    <span className="cs-stars" aria-label={t("stars", { n })}>
      {"★".repeat(n)}
      <span aria-hidden>{"★".repeat(5 - n)}</span>
    </span>
  );
}

function TestimonialsBlock({ s, ctx }: { s: SectionOf<"testimonials">; ctx: Ctx }) {
  const items = s.props.items;
  if (!items.length && !ctx.edit) return null;
  return (
    <section className="cs-section" id={ctx.anchors.get(s.id)}>
      <SectionTitle eyebrow={ctx.t("testimonialsEyebrow")} title={s.props.title || ctx.t("testimonialsTitle")} edit={field(ctx, s.id, "title")} />
      {items.length ? (
        <div className={s.variant === "carousel" ? "cs-quotes cs-quotes--carousel" : "cs-quotes"}>
          {items.map((t, i) => (
            <figure key={i} className="cs-quote cs-reveal">
              <Stars n={t.rating} />
              <blockquote>“{t.text}”</blockquote>
              <figcaption>
                {t.photoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.photoUrl} alt="" className="cs-quote__photo" loading="lazy" />
                )}
                <span className="cs-quote__who">
                  <strong>{t.name}</strong>
                  {t.role && <span>{t.role}</span>}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <Hint ctx={ctx}>{ctx.t("hintTestimonials")}</Hint>
      )}
    </section>
  );
}

function FaqBlock({ s, ctx }: { s: SectionOf<"faq">; ctx: Ctx }) {
  const items = s.props.items;
  if (!items.length && !ctx.edit) return null;
  return (
    <section className="cs-section cs-faq" id={ctx.anchors.get(s.id)}>
      <SectionTitle eyebrow={ctx.t("faqEyebrow")} title={s.props.title || ctx.t("faqTitle")} edit={field(ctx, s.id, "title")} />
      {items.length ? (
        <div className="cs-faq__list">
          {items.map((f, i) => (
            <details key={i} className="cs-faq__item cs-reveal" open={ctx.edit ? true : undefined}>
              <summary>
                <span {...field(ctx, s.id, `items.${i}.question`)}>{f.question}</span>
                <span aria-hidden>+</span>
              </summary>
              <p>{f.answer}</p>
            </details>
          ))}
        </div>
      ) : (
        <Hint ctx={ctx}>{ctx.t("hintFaq")}</Hint>
      )}
    </section>
  );
}

function VideoBlock({ s, ctx }: { s: SectionOf<"video">; ctx: Ctx }) {
  const src = videoEmbedUrl(s.props.url);
  if (!src && !ctx.edit) return null;
  return (
    <section className="cs-section cs-video" id={ctx.anchors.get(s.id)}>
      {(s.props.title || ctx.edit) && (
        <h2 className="cs-title cs-video__title" {...field(ctx, s.id, "title")}>
          {s.props.title || ctx.t("videoTitle")}
        </h2>
      )}
      <div className="cs-video__frame cs-reveal">
        {src ? (
          <iframe
            src={src}
            title={s.props.title || ctx.t("video")}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <div className="cs-video__empty">{ctx.t("hintVideo")}</div>
        )}
      </div>
    </section>
  );
}

function LinksBlock({ s, ctx }: { s: SectionOf<"links">; ctx: Ctx }) {
  const items = s.props.items;
  if (!items.length && !ctx.edit) return null;
  return (
    <section className="cs-section cs-links" id={ctx.anchors.get(s.id)}>
      {(s.props.title || ctx.edit) && (
        <h2 className="cs-title cs-links__title" {...field(ctx, s.id, "title")}>
          {s.props.title || ctx.t("links")}
        </h2>
      )}
      {items.length ? (
        <ul className="cs-links__list">
          {items.map((l, i) => (
            <li key={i}>
              <a href={l.url} target="_blank" rel="noreferrer" className="cs-links__item cs-reveal">
                <span>{l.label}</span>
                <span aria-hidden>↗</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Hint ctx={ctx}>{ctx.t("hintLinks")}</Hint>
      )}
    </section>
  );
}

function CtaBlock({ s, ctx }: { s: SectionOf<"cta">; ctx: Ctx }) {
  const href = s.props.url || (ctx.store.offers.length ? ctx.offersAnchor : undefined);
  if (!href && !ctx.edit) return null;
  const external = !!s.props.url;
  return (
    <section className="cs-section cs-closing">
      <p className="cs-closing__word cs-split" {...field(ctx, s.id, "title")}>
        {s.props.title || ctx.t("ctaTitle")}
      </p>
      {href && (
        <a
          href={href}
          className="cs-btn cs-btn--primary cs-btn--lg cs-reveal"
          {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
        >
          <span {...field(ctx, s.id, "buttonLabel")}>{s.props.buttonLabel || ctx.t("seeProducts")}</span>
          <span className="cs-btn__arrow" aria-hidden>
            {external ? "↗" : "↑"}
          </span>
        </a>
      )}
    </section>
  );
}

function CaptureBlock({ s, ctx }: { s: SectionOf<"email_capture">; ctx: Ctx }) {
  return (
    <section className="cs-section cs-capture" id={ctx.anchors.get(s.id)}>
      <div className="cs-capture__box cs-reveal">
        <h2 className="cs-title" {...field(ctx, s.id, "title")}>
          {s.props.title || ctx.t("captureTitle")}
        </h2>
        {s.props.text && <p className="cs-capture__text">{s.props.text}</p>}
        <EmailCaptureForm
          orgSlug={ctx.store.org.slug}
          buttonLabel={s.props.buttonLabel}
          successText={s.props.successText}
          disabled={ctx.edit}
        />
      </div>
    </section>
  );
}
