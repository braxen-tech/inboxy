"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MaskedInput } from "@/components/ui/masked-input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { digitalProductDetailsSchema } from "@/lib/form-schemas";
import { formatBrlInput } from "@/lib/masks";
import { createSupabaseBrowserClient } from "@/infrastructure/repositories/supabase-browser";
import { prepareDigitalProductUpload, updateDigitalProduct } from "./actions";

export interface EditableProduct {
  id: string;
  title: string;
  description: string | null;
  priceBrl: number | null;
  paymentType: "one_time" | "recurring";
  active: boolean;
  fileName: string;
  thumbnailUrl: string | null;
}

/** "Editar" on a digital product: a side panel with every field, the file and the cover. */
export function EditProductButton({ orgSlug, product }: { orgSlug: string; product: EditableProduct }) {
  const t = useTranslations("products");
  const te = useTranslations("productErrors");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const errorText = (key: string) => (te.has(key) ? te(key) : key);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    const formData = new FormData(e.currentTarget);
    formData.set("orgSlug", orgSlug);
    formData.set("productId", product.id);

    const check = digitalProductDetailsSchema.safeParse(Object.fromEntries(formData.entries()));
    if (!check.success) {
      setMessage({ type: "err", text: errorText(check.error.issues[0]?.message ?? "invalidDataCheckThe") });
      return;
    }

    const file = formData.get("file");
    formData.delete("file");
    const cover = formData.get("cover");
    if (!(cover instanceof File) || cover.size === 0) formData.delete("cover");

    startTransition(async () => {
      if (file instanceof File && file.size > 0) {
        // A new file goes straight to Storage, like on create (server actions only take a few MB).
        const prep = await prepareDigitalProductUpload(orgSlug, file.name, file.size);
        if ("error" in prep) {
          setMessage({ type: "err", text: prep.error ?? t("couldnTUploadThe") });
          return;
        }
        const supabase = createSupabaseBrowserClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        );
        const up = await supabase.storage
          .from("digital-products")
          .uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type || "application/octet-stream" });
        if (up.error) {
          setMessage({ type: "err", text: t("couldnTUploadThe") });
          return;
        }
        formData.set("filePath", prep.path);
        formData.set("contentType", file.type);
      }

      const r = await updateDigitalProduct(formData);
      if ("error" in r && r.error) {
        setMessage({ type: "err", text: r.error });
        return;
      }
      setMessage({ type: "ok", text: t("saved") });
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => { setMessage(null); setOpen(true); }} aria-label={t("edit")} className="shrink-0">
        <Pencil className="size-4" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{t("editTitle")}</SheetTitle>
            <SheetDescription>{t("editDescription")}</SheetDescription>
          </SheetHeader>

          <form id={`edit-product-${product.id}`} onSubmit={submit} className="flex-1 overflow-y-auto px-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`title-${product.id}`}>{t("name")}</Label>
              <Input id={`title-${product.id}`} name="title" required maxLength={200} defaultValue={product.title} />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`description-${product.id}`}>{t("description")}</Label>
              <Textarea id={`description-${product.id}`} name="description" rows={4} maxLength={2000} defaultValue={product.description ?? ""} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor={`price-${product.id}`}>{t("price")}</Label>
                <MaskedInput mask="brl" id={`price-${product.id}`} name="priceBrl" required defaultValue={formatBrlInput(product.priceBrl ?? 0)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`paymentType-${product.id}`}>{t("paymentType")}</Label>
                <select
                  id={`paymentType-${product.id}`}
                  name="paymentType"
                  defaultValue={product.paymentType}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="one_time">{t("oneTime")}</option>
                  <option value="recurring">{t("recurringMonthly")}</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={product.active} className="size-4" />
              {t("activeHint")}
            </label>

            <div className="space-y-2">
              <Label htmlFor={`file-${product.id}`}>{t("file")}</Label>
              <p className="text-xs text-muted-foreground truncate">{t("currentFile", { name: product.fileName })}</p>
              <Input id={`file-${product.id}`} name="file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.jpg,.jpeg,.png,.mp3,.mp4" />
              <p className="text-xs text-muted-foreground">{t("replaceFileHint")}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor={`cover-${product.id}`}>{t("cover")}</Label>
              {product.thumbnailUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={product.thumbnailUrl} alt="" className="w-full aspect-video object-cover rounded-md" />
              )}
              <Input id={`cover-${product.id}`} name="cover" type="file" accept="image/*" />
              {product.thumbnailUrl && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" name="removeCover" className="size-3.5" />
                  {t("removeCover")}
                </label>
              )}
              <p className="text-xs text-muted-foreground">{t("coverHint")}</p>
            </div>

            {message && (
              <p role={message.type === "err" ? "alert" : "status"} className={message.type === "ok" ? "text-sm text-green-600 dark:text-green-400" : "text-sm text-destructive"}>
                {message.text}
              </p>
            )}
          </form>

          <SheetFooter>
            <Button type="submit" form={`edit-product-${product.id}`} disabled={pending}>
              {pending ? t("saving") : t("save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
