import Link from "next/link";
import { buildBraxenWhatsAppUrl } from "@/lib/braxen-contact";
import { PLAN_COMPARISON, PLAN_COMPARISON_FOOTNOTE, PLANS, PLAN_IDS, TRIAL_DAYS } from "@/lib/plans";
import { useLocale, useTranslations } from "next-intl";
import { dataText } from "@/i18n/data-text";
import { SiteRoot } from "./site-root";
import { CreatorTemplatesDemo } from "./creator-templates-demo";
import {
  Bridge, Chip, Faq, Footer, GiantWord, HeroSplit, HorizontalCards, IconCalendar, IconCheck,
  Loader, Nav, Pricing, Statement, Steps, StorePhone,
} from "./parts";

const SIGNUP = "/login?plan=creator_courses";
const SIGNUP_STORE = "/login?plan=creator_store";

/**
 * /creators — landing for paid traffic: content creators selling courses, digital products and mentoring.
 * Only promise what ships, and keep the trial honest (14 days, card required, cancel any time).
 */
export function CreatorsLanding() {
  const t = useTranslations("creatorsLanding");
  const locale = useLocale();
  const whatsapp = buildBraxenWhatsAppUrl();
  const fee = Number(process.env.STRIPE_PLATFORM_FEE_PERCENT ?? "4");
  const creatorPlans = PLAN_IDS;
  const cheapest = Math.min(...creatorPlans.map((id) => PLANS[id].price));
  const tools: [string, string][] = [
    [t("siteWithYourOwn"), t("linktreeSiteBuilder")],
    [t("aiChat247"), t("chatbotTool")],
    [t("couponsAndSubscriptions"), t("separateCheckout")],
    [t("digitalProducts"), t("fileStore")],
    [t("mentoringSales"), t("standalonePaymentLink")],
    [t("coursesAndStudentArea"), t("coursePlatform")],
    [t("protectedVideo"), t("videoHosting")],
    [t("liveLessons"), t("liveStreamingTool")],
    [t("leadsAndCustomers"), t("crmSpreadsheet")],
    [t("eMailToYour"), t("eMailTool")],
    [t("pageAnalytics"), t("analyticsTool")],
    [t("ownDomain"), t("siteHosting")],
  ];

  return (
    <SiteRoot>
      <Loader />
      <Nav
        links={[
          { href: "#recursos", label: t("whatToSell") },
          { href: "#templates", label: t("templates") },
          { href: "#precos", label: t("pricing") },
          { href: "#duvidas", label: t("faq") },
        ]}
        switchLink={{ href: "/", label: t("forBusiness") }}
        cta={{ href: SIGNUP, label: t("createMyStore") }}
      />
      <main id="top">
        <HeroSplit
          eyebrow={t("heroEyebrow")}
          title={t.rich("panelTitle", { em: (c) => <em>{c}</em> })}
          lead={t("pickATemplateAdd")}
          actions={
            <>
              <Link className="btn btn--yellow btn--lg" href={SIGNUP} data-track="lead" data-plan="creator_courses">
                {t("tryFree", { days: TRIAL_DAYS })} <span className="arr">→</span>
              </Link>
              <a className="btn btn--secondary btn--lg" href="#templates">{t("seeTheTemplates")}</a>
            </>
          }
          trust={[t("heroTrustCancel", { days: TRIAL_DAYS }), t("heroTrustDelivery"), t("heroTrustPayment")]}
          visual={
            <div className="hs__device">
              <StorePhone
                initial="M" name="Mariana Costa" url="inboxy…/s/marianacosta" chips={[t("personalTrainer"), t("example")]} cta={t("viewFullStore")}
                products={[
                  { t: "C", tone: "blue", name: t("courseHomeWorkout"), meta: t("n12LessonsInstantAccess"), price: "R$ 197" },
                  { t: "M", tone: "coral", name: t("n11Mentoring"), meta: t("n60MinBookingLink"), price: "R$ 149" },
                  { t: "E", tone: "yellow", name: t("eBookNutritionGuide"), meta: t("pdfDeliveredByE"), price: "R$ 39" },
                ]}
              />
              <div className="hs__badge hs__badge--sale"><Chip icon={<IconCheck />} tone="yellow" title={t("saleApproved")} sub={t("r19700Course")} /></div>
              <div className="hs__badge hs__badge--access"><Chip icon={<IconCalendar />} tone="coral" title={t("mentoringSold")} sub={t("tomorrow200Pm")} /></div>
            </div>
          }
        />

        <Statement
          label={t("oneSiteFullyAutomatic")}
          aside={t("replaceLinktreeTheCourse")}
          asideCta={{ href: "#precos", label: t("seeThePlans") }}
        >
          {t.rich("statement", { b: (c) => <span className="b">{c}</span>, y: (c) => <span className="y">{c}</span> })}
        </Statement>

        <HorizontalCards
          id="recursos"
          title={t.rich("cardsTitle", { br: () => <br /> })}
          lead={t("aSalesPageFor")}
          cards={[
            { color: "blue", shape: "yellow", title: t("ecoSiteTitle"), text: t("ecoSiteText"), tag: t("allPlans") },
            { color: "yellow", shape: "coral", title: t("ecoAiTitle"), text: t("ecoAiText"), tag: t("allPlans") },
            { color: "ink", shape: "blue", title: t("ecoCheckoutTitle"), text: t("ecoCheckoutText"), tag: t("fromSalesPlan") },
            { color: "coral", shape: "ink", title: t("ecoProductsTitle"), text: t("ecoProductsText"), tag: t("fromSalesPlan") },
            { color: "white", shape: "blue", title: t("ecoCoursesTitle"), text: t("ecoCoursesText"), tag: t("storeCoursesPlan") },
            { color: "night", shape: "coral", title: t("ecoLeadsTitle"), text: t("ecoLeadsText"), tag: t("allPlans") },
            { color: "yellow", shape: "blue", title: t("ecoEmailTitle"), text: t("ecoEmailText"), tag: t("fromSalesPlan") },
            { color: "blue", shape: "coral", title: t("ecoAnalyticsTitle"), text: t("ecoAnalyticsText"), tag: t("allPlans") },
          ]}
        />

        <CreatorTemplatesDemo />

        <section className="allin" aria-label={t("pricing2")}>
          <GiantWord text={t("allIn1")} />
          <h2 className="sr">{t("everythingInOnePlatform")}</h2>
          <div className="allin__grid">
            <div>
            <p className="tools__head">{t("toolsHead", { count: tools.length })}</p>
            <div className="tools" id="tools">
              {tools.map(([a, b]) => (
                <div className="tool" key={a}>
                  <b>{a}</b>
                  <span className="tool__was">{t("insteadOf")}: <s>{b}</s></span>
                </div>
              ))}
            </div>
            </div>
            <div className="price" id="price">
              <span className="label">{t("withInboxyFrom")}</span>
              <div className="new">R$ {cheapest}<small>{t("perMonth")}</small></div>
              <p className="price__fee">{t("feeLine", { fee })}</p>
              <p>{t("noLockIn", { days: TRIAL_DAYS })}</p>
              <Link className="btn btn--yellow btn--lg" href={SIGNUP_STORE} data-track="lead" data-plan="creator_store">
                {t("tryFree", { days: TRIAL_DAYS })} <span className="arr">→</span>
              </Link>
            </div>
          </div>
        </section>

        <Steps
          title={t("fromSignUpTo")}
          steps={[
            { k: "01", title: t("createYourAccount"), text: t("step1", { days: TRIAL_DAYS }), meta: "2 min", color: "white" },
            { k: "02", title: t("buildYourSite"), text: t("pickOneOf10"), meta: "10 min", color: "yellow" },
            { k: "03", title: t("addYourProducts"), text: t("coursesEBooksSubscriptions"), meta: "15 min", color: "blue" },
            { k: "04", title: t("shareTheLink"), text: t("inYourInstagramBio"), meta: "24/7", color: "ink" },
          ]}
        />

        <Pricing
          id="precos"
          title={t("pricingTitle", { days: TRIAL_DAYS })}
          lead={t("pricingLead", { fee })}
          trialDays={TRIAL_DAYS}
          comparison={PLAN_COMPARISON}
          footnote={PLAN_COMPARISON_FOOTNOTE}
          plans={creatorPlans.map((id) => ({
            id,
            name: dataText(PLANS[id].name, locale),
            tagline: dataText(PLANS[id].tagline, locale),
            price: PLANS[id].price,
            features: PLANS[id].highlights.map((h) => dataText(h, locale)),
            featured: id === "creator_courses",
          }))}
        />

        <Faq
          id="duvidas"
          title={t.rich("faqTitle", { br: () => <br /> })}
          items={[
            { q: t("faqStackQ"), a: t("faqStackA") },
            { q: t("faqAiQ"), a: t("faqAiA") },
            { q: t("doINeedA"), a: t("faq1a", { days: TRIAL_DAYS }) },
            { q: t("howDoIGet"), a: t("youConnectYourStripe") },
            { q: t("faq3q"), a: t("faq3a", { fee }) },
            { q: t("whatSTheDifference"), a: t("storeSellsDigitalProducts") },
            { q: t("areMyVideosProtected"), a: t("yesLessonsOnlyPlay") },
            { q: t("canIUseIt"), a: t("yesPasteYourSite") },
            { q: t("canIChangePlans"), a: t("yesAnytimeInThe") },
          ]}
        />

        <Bridge
          color="night"
          shape="coral"
          label={t("haveABusiness")}
          title={t.rich("bridgeTitle", { br: () => <br /> })}
          text={t("aiAgentOnWhatsapp")}
          href="/"
          cta={t("seeInboxyForBusiness")}
        />

        <Footer
          id="comecar"
          title={t.rich("footerTitle", { br: () => <br />, y: (c) => <span className="y">{c}</span> })}
          text={t("footerText", { days: TRIAL_DAYS })}
          primary={{ href: SIGNUP, label: t("createMyStore") }}
          secondary={{ href: whatsapp, label: t("chatOnWhatsapp"), external: true }}
        />
      </main>
    </SiteRoot>
  );
}
