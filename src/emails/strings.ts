import type { EmailLocale } from "./theme";

/** Fixed strings of the e-mail frames that next-intl messages do not carry (headings of buyer e-mails). */
export const EMAIL_STRINGS: Record<EmailLocale, { purchaseHeading: string; enrollmentHeading: string; liveHeading: string; saleHeading: string; openPanel: string }> = {
  pt: {
    purchaseHeading: "Compra confirmada",
    enrollmentHeading: "Matrícula confirmada",
    liveHeading: "Nova live agendada",
    saleHeading: "Nova venda",
    openPanel: "Ver vendas",
  },
  en: {
    purchaseHeading: "Purchase confirmed",
    enrollmentHeading: "Enrollment confirmed",
    liveHeading: "New live session",
    saleHeading: "New sale",
    openPanel: "View sales",
  },
};
