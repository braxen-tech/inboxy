"use client";

import { Bot, MessagesSquare } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ASSISTANT_AUTO_OPEN, type StorePage } from "@/lib/store-page";
import type { PageAction } from "@/lib/store-page-editor";
import { Field } from "./section-forms";

const AUTO_OPEN_LABEL: Record<number, string> = {
  0: "Não abrir sozinha",
  10: "Depois de 10 segundos",
  20: "Depois de 20 segundos",
  30: "Depois de 30 segundos",
  60: "Depois de 1 minuto",
};

const selectCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** "IA" tab: the AI that answers visitors on the store, sells the catalog and hands off to the team. */
export function AssistantPanel({
  orgSlug,
  assistant,
  dispatch,
}: {
  orgSlug: string;
  assistant: StorePage["assistant"];
  dispatch: (a: PageAction) => void;
}) {
  const set = (patch: Partial<StorePage["assistant"]>) => dispatch({ type: "setAssistant", assistant: patch });

  return (
    <div className="space-y-5">
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4"
          checked={assistant.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
        />
        <span>
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <Bot className="size-4" /> IA na sua loja
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            Um assistente no canto da página tira dúvidas sobre os seus produtos, cursos e mentorias e envia o link de
            compra. Se a pessoa pedir, a conversa vai para você ou a sua equipe.
          </span>
        </span>
      </label>

      {assistant.enabled && (
        <>
          <Field
            label="Como a IA deve falar"
            hint="Opcional. A IA já conhece tudo o que está na sua loja: preços, descrições, aulas, perguntas frequentes e garantia."
            count={`${assistant.instructions.length}/1500`}
          >
            <Textarea
              rows={5}
              maxLength={1500}
              value={assistant.instructions}
              onChange={(e) => set({ instructions: e.target.value })}
              placeholder="Ex.: fale de um jeito leve, me chame de Ju, indique o curso completo para quem está começando."
            />
          </Field>

          <Field label="Abrir sozinha" hint="Abre uma vez por visita, só se a pessoa ainda não falou com a IA. No celular aparece um balão em vez de abrir a tela toda.">
            <select
              className={selectCls}
              value={assistant.autoOpenSeconds}
              onChange={(e) => set({ autoOpenSeconds: Number(e.target.value) })}
            >
              {ASSISTANT_AUTO_OPEN.map((n) => (
                <option key={n} value={n}>
                  {AUTO_OPEN_LABEL[n]}
                </option>
              ))}
            </select>
          </Field>

          {assistant.autoOpenSeconds > 0 && (
            <>
              <Field label="Primeira mensagem" hint="Aparece quando a IA abre sozinha." count={`${assistant.greeting.length}/140`}>
                <Input
                  maxLength={140}
                  value={assistant.greeting}
                  onChange={(e) => set({ greeting: e.target.value })}
                  placeholder="Oi! Ficou com alguma dúvida? Posso te ajudar a escolher."
                />
              </Field>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={assistant.sound} onChange={(e) => set({ sound: e.target.checked })} />
                Tocar um som suave ao abrir
              </label>
              {assistant.sound && (
                <p className="-mt-3 text-xs text-muted-foreground">
                  Os navegadores só deixam tocar som depois que a pessoa clicou ou tocou na página.
                </p>
              )}
            </>
          )}

          <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <MessagesSquare className="size-3.5" /> Onde ver as conversas
            </p>
            <p className="mt-1">
              Todas as conversas ficam em{" "}
              <a className="underline" href={`/${orgSlug}/inbox`} target="_blank" rel="noreferrer">
                Conversas
              </a>
              , no painel. Lá você ou a sua equipe respondem quando a IA transferir. A IA começa a responder depois que
              você publicar.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
