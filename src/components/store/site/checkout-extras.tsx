"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { type CheckoutExtraOffer, extraKey } from "@/lib/checkout-extras";

type Selection = { keys: string[]; toggle: (key: string) => void };

const ExtrasContext = createContext<Selection>({ keys: [], toggle: () => {} });

/** Shares the extras the buyer ticked with every buy button on the sales page (price card, closing, mobile bar). */
export function CheckoutExtrasProvider({ children }: { children: ReactNode }) {
  const [keys, setKeys] = useState<string[]>([]);
  const toggle = (key: string) => setKeys((k) => (k.includes(key) ? k.filter((x) => x !== key) : [...k, key]));
  return <ExtrasContext.Provider value={{ keys, toggle }}>{children}</ExtrasContext.Provider>;
}

export function useCheckoutExtrasSelection(): string[] {
  return useContext(ExtrasContext).keys;
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "Leve também": one card per extra, ticked by the buyer before the checkout opens. */
export function CheckoutExtrasPicker({ extras }: { extras: CheckoutExtraOffer[] }) {
  const t = useTranslations("storeSite");
  const { keys, toggle } = useContext(ExtrasContext);
  if (!extras.length) return null;
  return (
    <fieldset className="cs-extras">
      <legend className="cs-extras__title">{t("extrasTitle")}</legend>
      {extras.map((x) => {
        const key = extraKey(x.kind, x.id);
        const on = keys.includes(key);
        const discounted = x.priceBrl < x.regularPriceBrl;
        return (
          <label key={key} className={`cs-extra${on ? " is-on" : ""}`}>
            <input type="checkbox" checked={on} onChange={() => toggle(key)} />
            {x.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={x.imageUrl} alt="" className="cs-extra__img" />
            )}
            <span className="cs-extra__body">
              <span className="cs-extra__name">{x.title}</span>
              <span className="cs-extra__kind">{x.kind === "course" ? t("kind_course") : t("kind_digital")}</span>
            </span>
            <span className="cs-extra__price">
              {discounted && <s>{brl(x.regularPriceBrl)}</s>}
              <strong>
                + {brl(x.priceBrl)}
                {x.interval === "month" ? t("perMonth") : x.interval === "year" ? t("perYear") : ""}
              </strong>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
