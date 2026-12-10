import Link from "next/link";
import { buildBraxenWhatsAppUrl } from "@/lib/braxen-contact";
import { CREATOR_PLAN_COMPARISON, PLANS, TRIAL_DAYS, plansFor } from "@/lib/plans";
import { useLocale, useTranslations } from "next-intl";
import { dataText } from "@/i18n/data-text";
import { SiteRoot } from "./site-root";
import { CreatorTemplatesDemo } from "./creator-templates-demo";
import {
  Bridge, Chip, Faq, Float, Footer, GiantWord, Hero, HorizontalCards, IconCalendar, IconCheck,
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
  const creatorPlans = plansFor("creator");
  const cheapest = Math.min(...creatorPlans.map((id) => PLANS[id].price));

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
        <Hero
          words={[t("sell"), t("deliver"), t("grow")]}
          title={t("inboxyForCreatorsA")}
          meta={t("yourAgencyGradeCreator")}
          panelTitle={t.rich("panelTitle", { em: (c) => <em>{c}</em> })}
          panelText={t("pickATemplateAdd")}
          panelActions={
            <>
              <Link className="btn btn--yellow btn--lg" href={SIGNUP} data-track="lead" data-plan="creator_courses">
                {t("tryFree", { days: TRIAL_DAYS })} <span className="arr">→</span>
              </Link>
              <a className="btn btn--ghost-light btn--lg" href="#templates">{t("seeTheTemplates")}</a>
            </>
          }
          rightBig={t("daysBig", { days: TRIAL_DAYS })}
          rightSmall={t("freeToTryCancel")}
          phone={
            <StorePhone
              initial="M" name="Mariana Costa" url="inboxy…/s/marianacosta" chips={[t("personalTrainer"), t("example")]} cta={t("viewFullStore")}
              products={[
                { t: "C", tone: "blue", name: t("courseHomeWorkout"), meta: t("n12LessonsInstantAccess"), price: "R$ 197" },
                { t: "M", tone: "coral", name: t("n11Mentoring"), meta: t("n60MinBookingLink"), price: "R$ 149" },
                { t: "E", tone: "yellow", name: t("eBookNutritionGuide"), meta: t("pdfDeliveredByE"), price: "R$ 39" },
              ]}
            />
          }
          floats={
            <>
              <Float speed={1.6} style={{ left: "7%", top: "62%" }}><Chip icon={<IconCheck />} tone="yellow" title={t("saleApproved")} sub={t("r19700Course")} /></Float>
              <Float speed={1.2} style={{ right: "8%", top: "30%" }}><Chip icon={<IconCalendar />} tone="coral" title={t("mentoringSold")} sub={t("tomorrow200Pm")} /></Float>
              <Float speed={2} style={{ right: "14%", top: "70%" }}><div className="bub bub--bot">{t("yourAccessIsIn")}<small>{t("inboxyAutomatic")}</small></div></Float>
              <Float speed={0.8} style={{ left: "16%", top: "24%" }}><div className="bub bub--in">{t("anySpotsLeftFor")}<small>WhatsApp · 09:41</small></div></Float>
              <Float speed={2.4} style={{ left: "40%", top: "16%" }}><div className="coin">R$</div></Float>
              <Float speed={1.4} style={{ right: "30%", top: "80%" }}><div className="coin" style={{ width: 48, height: 48, fontSize: 16 }}>+1</div></Float>
            </>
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
            { color: "blue", shape: "yellow", title: t("onlineCourses"), text: t("modulesAndProtectedVideo"), tag: t("storeCoursesPlan") },
            { color: "yellow", shape: "coral", title: t("digitalProducts"), text: t("eBooksTemplatesAnd"), tag: t("filesUpTo100") },
            { color: "ink", shape: "blue", title: t("mentoring"), text: t("sell11Sessions"), tag: t("allPlans") },
            { color: "coral", shape: "ink", title: t("liveLessons"), text: t("streamToYourStudents"), tag: t("storeCoursesPlan") },
            { color: "white", shape: "blue", title: t("subscriptions"), text: t("chargeMonthlyOrYearly"), tag: t("automaticRecurringBilling") },
            { color: "night", shape: "coral", title: t("couponsAndEMail"), text: t("createDiscountCouponsAnd"), tag: t("allPlans") },
          ]}
        />

        <CreatorTemplatesDemo />

        <section className="allin" aria-label={t("pricing2")}>
          <GiantWord text={t("allIn1")} />
          <h2 className="sr">{t("everythingInOnePlatform")}</h2>
          <div className="allin__grid">
            <div className="tools" id="tools">
              {[
                [t("siteWithYourOwn"), t("linktreeSiteBuilder")],
                [t("coursesAndStudentArea"), t("coursePlatform")],
                [t("protectedVideo"), t("videoHosting")],
                [t("digitalProducts"), t("fileStore")],
                [t("mentoringSales"), t("standalonePaymentLink")],
                [t("liveLessons"), t("liveStreamingTool")],
                [t("eMailToYour"), t("eMailTool")],
                [t("couponsAndSubscriptions"), t("separateCheckout")],
              ].map(([a, b]) => (
                <div className="tool" key={a}><b>{a}</b><s>{b}</s></div>
              ))}
            </div>
            <div className="price" id="price">
              <span className="label">{t("withInboxyFrom")}</span>
              <div className="new">R$ <span id="newPrice" data-target={cheapest}>{cheapest}</span><small>{t("perMonth")}</small></div>
              <p>{t("trialLine", { days: TRIAL_DAYS })}</p>
              <Link className="btn btn--yellow btn--lg" href={SIGNUP_STORE} data-track="lead" data-plan="creator_store">
                {t("startMyTrial")} <span className="arr">→</span>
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
          comparison={CREATOR_PLAN_COMPARISON}
          footnote={null}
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
