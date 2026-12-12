import type * as React from "react";
import { render } from "@react-email/render";

export interface RenderedEmail {
  subject: string;
  html: string;
  /** Plain-text alternative: sent next to the HTML (better deliverability, readable in text-only clients). */
  text: string;
}

/** Renders a template on the server into the HTML and plain-text bodies Resend sends. */
export async function renderEmail(subject: string, element: React.ReactElement): Promise<RenderedEmail> {
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject, html, text };
}
