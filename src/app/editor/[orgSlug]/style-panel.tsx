"use client";

import { AlertTriangle, Check } from "lucide-react";
import { Label } from "@/components/ui/label";
import { contrastRatio, STORE_PALETTES, STORE_TEMPLATES, type StorePalette, type StoreTheme } from "@/lib/store-theme";
import type { PageAction } from "@/lib/store-page-editor";
import { Field } from "./section-forms";

const FONTS: { value: StoreTheme["fontFamily"]; label: string; css: string }[] = [
  { value: "bricolage", label: "Bricolage", css: "var(--font-bricolage), system-ui" },
  { value: "geist", label: "Geist", css: "var(--font-geist-sans), system-ui" },
  { value: "inter", label: "Inter", css: "Inter, system-ui" },
  { value: "poppins", label: "Poppins", css: "Poppins, system-ui" },
  { value: "playfair", label: "Playfair", css: "'Playfair Display', Georgia, serif" },
  { value: "mono", label: "Mono", css: "var(--font-geist-mono), ui-monospace, monospace" },
];

const RADIUS: { value: StoreTheme["borderRadius"]; label: string }[] = [
  { value: "sm", label: "Retos" },
  { value: "md", label: "Suaves" },
  { value: "lg", label: "Redondos" },
  { value: "full", label: "Bem redondos" },
];

function samePalette(theme: StoreTheme, p: StorePalette) {
  return (
    theme.backgroundColor.toLowerCase() === p.backgroundColor &&
    theme.textColor.toLowerCase() === p.textColor &&
    theme.cardColor.toLowerCase() === p.cardColor
  );
}

/** Style tab: template, ready-made palettes, accent color (with contrast warning), font and corners. */
export function StylePanel({ theme, dispatch }: { theme: StoreTheme; dispatch: (a: PageAction) => void }) {
  const setTheme = (patch: Partial<StoreTheme>) => dispatch({ type: "setTheme", theme: { ...theme, ...patch } });
  const palettes = STORE_PALETTES[theme.template];
  const accentContrast = contrastRatio(theme.primaryColor, theme.backgroundColor);
  const textContrast = contrastRatio(theme.textColor, theme.backgroundColor);

  function pickTemplate(id: StoreTheme["template"]) {
    if (id === theme.template) return;
    const t = STORE_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    const custom = !STORE_PALETTES[theme.template].some((p) => samePalette(theme, p));
    if (custom && !window.confirm("Trocar de template aplica as cores dele. Suas cores personalizadas serão substituídas. Continuar?")) return;
    // Keep the creator's accent color when it reads well on the new background.
    const keepAccent = contrastRatio(theme.primaryColor, t.theme.backgroundColor) >= 3;
    dispatch({
      type: "setTheme",
      theme: { ...t.theme, primaryColor: keepAccent ? theme.primaryColor : t.theme.primaryColor, coverImageUrl: theme.coverImageUrl },
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>Template</Label>
        <div className="grid grid-cols-2 gap-2">
          {STORE_TEMPLATES.map((t) => {
            const active = t.id === theme.template;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => pickTemplate(t.id)}
                aria-pressed={active}
                className={`overflow-hidden rounded-lg border-2 text-left transition-colors ${active ? "border-primary" : "border-transparent hover:border-muted-foreground/30"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.previewDesktop} alt="" className="aspect-[4/3] w-full bg-muted object-cover" />
                <span className="flex items-center justify-between gap-1 px-1.5 py-1 text-xs font-medium">
                  {t.name}
                  <span className="font-normal text-muted-foreground">{t.category}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{STORE_TEMPLATES.find((t) => t.id === theme.template)?.description}</p>
      </div>

      <div className="space-y-2">
        <Label>Paleta</Label>
        <div className="grid grid-cols-2 gap-2">
          {palettes.map((p) => {
            const active = samePalette(theme, p) && theme.primaryColor.toLowerCase() === p.primaryColor;
            return (
              <button
                key={p.name}
                type="button"
                onClick={() =>
                  setTheme({
                    colorScheme: p.colorScheme,
                    primaryColor: p.primaryColor,
                    backgroundColor: p.backgroundColor,
                    cardColor: p.cardColor,
                    textColor: p.textColor,
                  })
                }
                className={`flex items-center gap-2 rounded-lg border p-2 text-left text-xs font-medium ${active ? "border-primary ring-1 ring-primary" : "hover:bg-muted"}`}
              >
                <span className="flex overflow-hidden rounded-md border" aria-hidden>
                  <span className="size-6" style={{ background: p.backgroundColor }} />
                  <span className="size-6" style={{ background: p.primaryColor }} />
                  <span className="size-6" style={{ background: p.textColor }} />
                </span>
                <span className="flex-1">{p.name}</span>
                {active && <Check className="size-4 text-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      <Field label="Cor de destaque" hint="Botões, preços e detalhes.">
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={theme.primaryColor}
            aria-label="Cor de destaque"
            onChange={(e) => setTheme({ primaryColor: e.target.value })}
            className="h-9 w-12 cursor-pointer rounded border bg-transparent p-0.5"
          />
          <code className="text-xs text-muted-foreground">{theme.primaryColor}</code>
        </div>
        {accentContrast < 2.2 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            Essa cor quase some no fundo. Escolha uma mais forte ou uma paleta pronta.
          </p>
        )}
        {textContrast < 4.5 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            O texto está com pouco contraste com o fundo. Use uma paleta pronta.
          </p>
        )}
      </Field>

      <div className="space-y-2">
        <Label>Fonte dos títulos</Label>
        <div className="grid grid-cols-2 gap-2">
          {FONTS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setTheme({ fontFamily: f.value })}
              aria-pressed={theme.fontFamily === f.value}
              className={`rounded-lg border px-3 py-2 text-left text-base font-semibold ${theme.fontFamily === f.value ? "border-primary ring-1 ring-primary" : "hover:bg-muted"}`}
              style={{ fontFamily: f.css }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label>Cantos</Label>
        <div className="grid grid-cols-4 gap-1.5">
          {RADIUS.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setTheme({ borderRadius: r.value })}
              aria-pressed={theme.borderRadius === r.value}
              className={`rounded-md border px-1 py-1.5 text-[11px] font-medium ${theme.borderRadius === r.value ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
