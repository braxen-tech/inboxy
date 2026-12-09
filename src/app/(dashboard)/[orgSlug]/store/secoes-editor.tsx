"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { storeSectionsSchema, type StoreSections } from "@/lib/store-sections";
import { saveStoreSections } from "./actions";

/** Texts of the creator's site: headline, about, testimonials, FAQ and guarantee. Empty sections stay hidden. */
export function StoreSecoesEditor({ orgSlug, initial }: { orgSlug: string; initial: StoreSections }) {
  const [s, setS] = useState<StoreSections>(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function save() {
    const parsed = storeSectionsSchema.safeParse(s);
    if (!parsed.success) {
      setMsg({ ok: false, text: parsed.error.issues[0]?.message ?? "Confira os campos." });
      return;
    }
    start(async () => {
      const r = await saveStoreSections(orgSlug, parsed.data);
      setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "Seções salvas." });
    });
  }

  return (
    <div className="space-y-8 max-w-2xl">
      <section className="space-y-2">
        <Label htmlFor="headline">Frase principal</Label>
        <Input
          id="headline"
          maxLength={80}
          placeholder="Ex.: Aprenda fotografia com quem vive dela."
          value={s.headline}
          onChange={(e) => setS({ ...s, headline: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">Aparece em letras grandes no topo. Sem ela, mostramos o seu nome.</p>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Sobre você</h3>
        <Input
          maxLength={80}
          placeholder="Título (ex.: Oi, eu sou a Mari)"
          value={s.about.title}
          onChange={(e) => setS({ ...s, about: { ...s.about, title: e.target.value } })}
        />
        <Textarea
          rows={6}
          maxLength={1500}
          placeholder="Conte a sua história, sua experiência e para quem é o seu conteúdo. Deixe uma linha em branco entre parágrafos."
          value={s.about.text}
          onChange={(e) => setS({ ...s, about: { ...s.about, text: e.target.value } })}
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Depoimentos ({s.testimonials.length}/12)</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={s.testimonials.length >= 12}
            onClick={() => setS({ ...s, testimonials: [...s.testimonials, { name: "", role: "", text: "" }] })}
          >
            <Plus className="size-4" /> Adicionar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Use só depoimentos reais, com autorização de quem escreveu.</p>
        {s.testimonials.map((t, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex gap-2">
              <Input
                placeholder="Nome"
                maxLength={60}
                value={t.name}
                onChange={(e) => setS({ ...s, testimonials: s.testimonials.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
              />
              <Input
                placeholder="Quem é (opcional)"
                maxLength={60}
                value={t.role}
                onChange={(e) => setS({ ...s, testimonials: s.testimonials.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remover depoimento"
                onClick={() => setS({ ...s, testimonials: s.testimonials.filter((_, j) => j !== i) })}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <Textarea
              rows={3}
              maxLength={400}
              placeholder="O que a pessoa disse"
              value={t.text}
              onChange={(e) => setS({ ...s, testimonials: s.testimonials.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
            />
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Perguntas frequentes ({s.faq.length}/12)</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={s.faq.length >= 12}
            onClick={() => setS({ ...s, faq: [...s.faq, { question: "", answer: "" }] })}
          >
            <Plus className="size-4" /> Adicionar
          </Button>
        </div>
        {s.faq.map((f, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex gap-2">
              <Input
                placeholder="Pergunta"
                maxLength={160}
                value={f.question}
                onChange={(e) => setS({ ...s, faq: s.faq.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remover pergunta"
                onClick={() => setS({ ...s, faq: s.faq.filter((_, j) => j !== i) })}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <Textarea
              rows={3}
              maxLength={800}
              placeholder="Resposta"
              value={f.answer}
              onChange={(e) => setS({ ...s, faq: s.faq.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })}
            />
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <Label htmlFor="guarantee">Garantia</Label>
        <Textarea
          id="guarantee"
          rows={2}
          maxLength={300}
          placeholder="Ex.: 7 dias de garantia. Não gostou? Devolvemos o seu dinheiro."
          value={s.guarantee}
          onChange={(e) => setS({ ...s, guarantee: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">Aparece junto do preço nas páginas de venda.</p>
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={pending}>
          {pending ? "Salvando…" : "Salvar seções"}
        </Button>
        {msg && <p className={msg.ok ? "text-sm text-green-600" : "text-sm text-destructive"}>{msg.text}</p>}
      </div>
    </div>
  );
}
