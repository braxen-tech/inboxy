import type { EmailBlock } from "@/lib/audience";
import { CtaButton, EmailLayout } from "../components";
import { color, font } from "../theme";

export interface FeaturedProps {
  title: string;
  priceLabel: string | null;
  imageUrl: string | null;
  url: string;
  cta: string;
}

export interface BroadcastEmailProps {
  companyName: string;
  preview: string;
  /** Paragraphs → lines → pieces (see parseBroadcastText). */
  blocks: EmailBlock[];
  featured?: FeaturedProps | null;
  unsubscribeUrl: string;
}

/** A campaign: the company's text in the Inboxy frame, signed by the company, with the unsubscribe link. */
export function BroadcastEmail({ companyName, preview, blocks, featured, unsubscribeUrl }: BroadcastEmailProps) {
  return (
    <EmailLayout preview={preview} senderName={companyName} unsubscribeUrl={unsubscribeUrl} footerNote={`Você recebeu este e-mail de ${companyName} porque comprou ou se inscreveu na página.`}>
      {blocks.map((lines, i) => (
        <p key={i} style={{ margin: "0 0 16px", fontSize: 16, lineHeight: "26px", color: color.ink, fontFamily: font.text }}>
          {lines.map((line, j) => (
            <span key={j}>
              {j > 0 ? <br /> : null}
              {line.map((piece, k) =>
                piece.type === "bold" ? (
                  <strong key={k} style={{ fontWeight: 600 }}>
                    {piece.value}
                  </strong>
                ) : piece.type === "link" ? (
                  <a key={k} href={piece.href} style={{ color: color.blueText }}>
                    {piece.label}
                  </a>
                ) : (
                  <span key={k}>{piece.value}</span>
                ),
              )}
            </span>
          ))}
        </p>
      ))}
      {featured ? (
        <div style={{ border: `1px solid ${color.line}`, borderRadius: 12, padding: 20, margin: "8px 0 16px", backgroundColor: color.paper }}>
          {featured.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={featured.imageUrl} alt="" width={456} style={{ display: "block", width: "100%", maxWidth: 456, height: "auto", borderRadius: 8, margin: "0 0 16px" }} />
          ) : null}
          <p style={{ margin: "0 0 4px", fontFamily: font.display, fontWeight: 800, fontSize: 20, color: color.ink }}>{featured.title}</p>
          {featured.priceLabel ? <p style={{ margin: "0 0 12px", fontFamily: font.mono, fontSize: 15, color: color.inkMuted }}>{featured.priceLabel}</p> : null}
          <CtaButton href={featured.url}>{featured.cta}</CtaButton>
        </div>
      ) : null}
    </EmailLayout>
  );
}
