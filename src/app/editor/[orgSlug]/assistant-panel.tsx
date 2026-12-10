"use client";
import { useTranslations } from "next-intl";

import { Bot, MessagesSquare } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ASSISTANT_AUTO_OPEN, type StorePage } from "@/lib/store-page";
import type { PageAction } from "@/lib/store-page-editor";
import { Field } from "./section-forms";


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
  const t = useTranslations("assistantPanel");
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
            <Bot className="size-4" /> {t("aiInYourStore")}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {t("intro")}
          </span>
        </span>
      </label>

      {assistant.enabled && (
        <>
          <Field
            label={t("howTheAiShould")}
            hint={t("optionalTheAiAlready")}
            count={`${assistant.instructions.length}/1500`}
          >
            <Textarea
              rows={5}
              maxLength={1500}
              value={assistant.instructions}
              onChange={(e) => set({ instructions: e.target.value })}
              placeholder={t("eGKeepIt")}
            />
          </Field>

          <Field label={t("openAutomatically")} hint={t("opensOncePerVisit")}>
            <select
              className={selectCls}
              value={assistant.autoOpenSeconds}
              onChange={(e) => set({ autoOpenSeconds: Number(e.target.value) })}
            >
              {ASSISTANT_AUTO_OPEN.map((n) => (
                <option key={n} value={n}>
                  {t(`autoOpen_${n}`)}
                </option>
              ))}
            </select>
          </Field>

          {assistant.autoOpenSeconds > 0 && (
            <>
              <Field label={t("firstMessage")} hint={t("showsWhenTheAi")} count={`${assistant.greeting.length}/140`}>
                <Input
                  maxLength={140}
                  value={assistant.greeting}
                  onChange={(e) => set({ greeting: e.target.value })}
                  placeholder={t("hiAnyQuestionsI")}
                />
              </Field>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={assistant.sound} onChange={(e) => set({ sound: e.target.checked })} />
                {t("playASoftSound")}
              </label>
              {assistant.sound && (
                <p className="-mt-3 text-xs text-muted-foreground">
                  {t("browsersOnlyAllowSound")}
                </p>
              )}
            </>
          )}

          <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <MessagesSquare className="size-3.5" /> {t("whereToSeeConversations")}
            </p>
            <p className="mt-1">
              {t.rich("whereConversations", {
                a: (c: React.ReactNode) => (
                  <a className="underline" href={`/${orgSlug}/inbox`} target="_blank" rel="noreferrer">
                    {c}
                  </a>
                ),
              })}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
