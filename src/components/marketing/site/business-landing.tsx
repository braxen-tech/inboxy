import { creatorMarketingEnabled } from "@/lib/features";
import { buildBraxenWhatsAppUrl } from "@/lib/braxen-contact";
import { useLocale, useTranslations } from "next-intl";
import { dataText } from "@/i18n/data-text";
import { SiteRoot } from "./site-root";
import {
  Bridge, ChatPhone, Chip, Float, Footer, GiantWord, Hero, HorizontalCards, IconCalendar, IconCheck,
  Loader, Nav, Pricing, Statement, Steps, StickyDashboard,
} from "./parts";
import { PLANS, PLAN_IDS, TRIAL_DAYS } from "@/lib/plans";

/**
 * Home page — focused on companies (AI agent + Inbox).
 * Sells the whole operation (agent, inbox, leads, payments, store). Only promise what ships: channels are
 * WhatsApp, Telegram and the website chat.
 */
export function BusinessLanding() {
  const t = useTranslations("businessLanding");
  const locale = useLocale();
  const creators = creatorMarketingEnabled();
  const whatsapp = buildBraxenWhatsAppUrl();

  return (
    <SiteRoot>
      <Loader />
      <Nav
        links={[
          { href: "#painel", label: t("inboxAndLeads") },
          { href: "#agente", label: t("aiAgent") },
          { href: "#como-funciona", label: t("howItWorks") },
          { href: "#precos", label: t("pricing") },
        ]}
        switchLink={creators ? { href: "/creators", label: t("forCreators") } : undefined}
        cta={{ href: "#comecar", label: t("talkToAnExpert") }}
      />
      <main id="top">
        <Hero
          words={[t("serve"), t("sell"), t("book")]}
          title={t("inboxyServeSellAnd")}
          meta={t("yourCompanySAi")}
          panelTitle={t.rich("panelTitle", { em: (c) => <em>{c}</em> })}
          panelText={t("connectWhatsappTelegramAnd")}
          panelActions={
            <>
              <a className="btn btn--yellow btn--lg" href={whatsapp} target="_blank" rel="noopener noreferrer">{t("talkToAnExpert")} <span className="arr">→</span></a>
              <a className="btn btn--ghost-light btn--lg" href="#painel">{t("seeHowItWorks")}</a>
            </>
          }
          rightBig="24/7"
          rightSmall={t("serviceThatNeverSleeps")}
          phone={<ChatPhone />}
          floats={
            <>
              <Float speed={1.6} style={{ left: "7%", top: "62%" }}><Chip icon={<IconCheck />} tone="yellow" title={t("paymentReceived")} sub={t("r12000Pix")} /></Float>
              <Float speed={1.2} style={{ right: "8%", top: "30%" }}><Chip icon={<IconCalendar />} tone="coral" title={t("appointmentBooked")} sub={t("tomorrow400Pm")} /></Float>
              <Float speed={2} style={{ right: "14%", top: "70%" }}><div className="bub bub--bot">{t("anythingElseICan")}<small>{t("aiAgentWebsite")}</small></div></Float>
              <Float speed={0.8} style={{ left: "16%", top: "24%" }}><div className="bub bub--in">{t("areYouOpenOn")}<small>WhatsApp · 09:41</small></div></Float>
              <Float speed={2.4} style={{ left: "40%", top: "16%" }}><div className="coin">IA</div></Float>
              <Float speed={1.4} style={{ right: "30%", top: "80%" }}><div className="coin" style={{ width: 48, height: 48, fontSize: 16 }}>+1</div></Float>
            </>
          }
        />

        <Statement
          label={t("serviceSalesBooking")}
          aside={t("replaceCalendlyLoosePayment")}
          asideCta={{ href: "#painel", label: t("seeHowItWorks") }}
        >
          {t.rich("statement", { b: (c) => <span className="b">{c}</span>, y: (c) => <span className="y">{c}</span> })}
        </Statement>

        <StickyDashboard
          id="painel"
          label={t("forBusiness")}
          title={t.rich("dashTitle", { br: () => <br /> })}
          features={[
            { hl: "dInbox", num: t("n01Connect"), title: t("connectYourCompanyS"), text: t("bringYourWhatsappNumber"), tags: ["WhatsApp", "Telegram", t("websiteChat")] },
            { hl: "dInbox", num: t("n02Automate"), title: t("anAiAgentThat"), text: t("trainedOnYourBusiness") },
            { hl: "dInbox", num: t("n03ServeTogether"), title: t("yourTeamStepsIn"), text: t("seeEveryConversationIn") },
            { hl: "dStats", num: t("n04KnowYourCustomers"), title: t("everyConversationBecomesA"), text: t("theAiTagsEach") },
            { hl: "dChart", num: t("n05SellMore"), title: t("sellInChatAndStore"), text: t("sellInChatAndStoreText"), tags: [t("completePlan")], cta: { href: "#comecar", label: t("talkToAnExpert") } },
          ]}
        />

        <HorizontalCards
          id="agente"
          title={t.rich("agentTitle", { br: () => <br /> })}
          lead={t("anAgentThatKnows")}
          cards={[
            { color: "blue", shape: "yellow", title: t("answersQuestions"), text: t("pricesHoursAddressPolicies"), tag: t("knowledgeBase") },
            { color: "yellow", shape: "coral", title: t("booksAppointments"), text: t("showsOpenSlotsAnd"), tag: t("replacesCalendly") },
            { color: "ink", shape: "blue", title: t("sellsAndCharges"), text: t("chargesForTheServices"), tag: t("alwaysTheRightPrice") },
            { color: "coral", shape: "ink", title: t("callsAHuman"), text: t("whenNeededHandsOff"), tag: t("noLostCustomers") },
            { color: "white", shape: "blue", title: t("followsUp"), text: t("ifTheCustomerStops"), tag: t("automaticFollowUp") },
            { color: "night", shape: "coral", title: t("organizesYourLeads"), text: t("everyConversationBecomesA2"), tag: t("privacyLgpd") },
          ]}
        />

        <section className="allin" aria-label={t("whoItSFor")}>
          <GiantWord text="24/7." />
          <h2 className="sr">{t("service24HoursA")}</h2>
          <div className="allin__grid">
            <div className="segs" id="tools">
              <div className="seg"><span>01</span><div><b>{t("petShopsAndVets")}</b><small>{t("groomingAppointmentsOpenSlots")}</small></div></div>
              <div className="seg"><span>02</span><div><b>{t("clinicsAndPractices")}</b><small>{t("bookingProcedureQuestionsAnd")}</small></div></div>
              <div className="seg"><span>03</span><div><b>{t("salonsAndBarbershops")}</b><small>{t("openSlotsConfirmationAnd")}</small></div></div>
              <div className="seg"><span>04</span><div><b>{t("serviceProviders")}</b><small>{t("quotesVisitsAndCustomer")}</small></div></div>
            </div>
            <div className="price impl" id="price">
              <span className="label">{t("tailoredSetup")}</span>
              <div className="new" style={{ marginTop: 16 }}>{t("liveInDays")}</div>
              <p>{t("ourTeamSetsUp")}</p>
              <a className="btn btn--yellow btn--lg" href={whatsapp} target="_blank" rel="noopener noreferrer">{t("chatOnWhatsapp")} <span className="arr">→</span></a>
            </div>
          </div>
        </section>

        <Steps
          title={t("fromFirstContactTo")}
          steps={[
            { k: "01", title: t("connectYourChannels"), text: t("whatsappTelegramAndYour"), meta: t("minutes"), color: "white" },
            { k: "02", title: t("trainTheAgent"), text: t("sendPricesServicesHours"), meta: t("n1Day"), color: "yellow" },
            { k: "03", title: t("connectCalendarAndPayments"), text: t("addYourServicesAnd"), meta: t("minutes"), color: "blue" },
            { k: "04", title: t("followAlongInThe"), text: t("conversationsBookingsPaymentsAnd"), meta: "24/7", color: "ink" },
          ]}
        />

        <Pricing
          id="precos"
          title={t("pricingTitle", { days: TRIAL_DAYS })}
          lead={t("allPlansIncludeWhatsapp")}
          trialDays={TRIAL_DAYS}
          plans={PLAN_IDS.map((id) => ({
            id,
            name: dataText(PLANS[id].name, locale),
            tagline: dataText(PLANS[id].tagline, locale),
            price: PLANS[id].price,
            features: PLANS[id].highlights.map((h) => dataText(h, locale)),
            featured: id === "professional",
          }))}
        />

        {creators && (
          <Bridge
            color="yellow"
            shape="blue"
            label={t("areYouAContent")}
            title={t.rich("bridgeTitle", { br: () => <br /> })}
            text={t("sellCoursesEBooks")}
            href="/creators"
            cta={t("discoverInboxyForCreators")}
          />
        )}

        <Footer
          id="comecar"
          title={t.rich("footerTitle", { br: () => <br />, y: (c) => <span className="y">{c}</span> })}
          text={t("talkToAnExpert2")}
          primary={{ href: whatsapp, label: t("chatOnWhatsapp"), external: true }}
          secondary={{ href: "/login?mode=signup", label: t("tryFree", { days: TRIAL_DAYS }) }}
        />
      </main>
    </SiteRoot>
  );
}
