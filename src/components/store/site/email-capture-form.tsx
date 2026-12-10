"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { subscribeToStore } from "@/app/(store)/s/[slug]/actions";

/** Form of the "Captura de e-mail" section. In the editor preview it does nothing. */
export function EmailCaptureForm({
  orgSlug,
  buttonLabel,
  successText,
  disabled,
}: {
  orgSlug: string;
  buttonLabel: string;
  successText: string;
  disabled?: boolean;
}) {
  const t = useTranslations("storeSite");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (done) {
    return (
      <p className="cs-capture__done" role="status">
        {successText || t("captureDone")}
      </p>
    );
  }

  return (
    <form
      className="cs-capture__form"
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled) return;
        setError(null);
        start(async () => {
          const r = await subscribeToStore({ orgSlug, email });
          if ("error" in r) setError(r.error);
          else setDone(true);
        });
      }}
    >
      <label className="sr-only" htmlFor="cs-capture-email">
        {t("captureEmail")}
      </label>
      <input
        id="cs-capture-email"
        type="email"
        required
        autoComplete="email"
        placeholder="seu@email.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="cs-capture__input"
      />
      <button type="submit" className="cs-btn cs-btn--primary" disabled={pending}>
        {pending ? t("sending") : buttonLabel || t("captureButton")}
      </button>
      {error && (
        <p className="cs-capture__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
