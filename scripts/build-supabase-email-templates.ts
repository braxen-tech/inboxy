/**
 * Generates the Supabase Auth e-mail templates (supabase/templates/*.html) from the React Email templates, keeping
 * Supabase's {{ .ConfirmationURL }} variables. Run: npm run email:build-auth
 * Also writes supabase/templates/subjects.json (the subject of each template) for the apply step.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { render } from "@react-email/render";
import { AUTH_COPY, AuthEmail, type AuthEmailKind } from "../src/emails/templates/auth";

/** Our template name → the file and the key Supabase's Auth config uses for it. */
const TEMPLATES: Record<AuthEmailKind, { file: string; apiKey: string }> = {
  confirmation: { file: "confirmation.html", apiKey: "confirmation" },
  magic_link: { file: "magic_link.html", apiKey: "magic_link" },
  recovery: { file: "recovery.html", apiKey: "recovery" },
  invite: { file: "invite.html", apiKey: "invite" },
  email_change: { file: "email_change.html", apiKey: "email_change" },
  reauthentication: { file: "reauthentication.html", apiKey: "reauthentication" },
};

async function main() {
  const dir = path.join(process.cwd(), "supabase", "templates");
  mkdirSync(dir, { recursive: true });
  const subjects: Record<string, string> = {};
  for (const [kind, t] of Object.entries(TEMPLATES) as [AuthEmailKind, (typeof TEMPLATES)[AuthEmailKind]][]) {
    const html = await render(createElement(AuthEmail, { kind }));
    writeFileSync(path.join(dir, t.file), html);
    subjects[t.apiKey] = AUTH_COPY[kind].subject;
  }
  writeFileSync(path.join(dir, "subjects.json"), JSON.stringify(subjects, null, 2) + "\n");
  console.log(`Wrote ${Object.keys(TEMPLATES).length} templates to ${dir}`);
}

main();
