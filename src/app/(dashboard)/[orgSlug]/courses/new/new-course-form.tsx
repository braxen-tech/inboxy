"use client";
import { useTranslations } from "next-intl";

import { useTransition, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MaskedInput } from "@/components/ui/masked-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createCourse } from "../actions";

interface Props {
  orgSlug: string;
}

export function NewCourseForm({ orgSlug }: Props) {
  const t = useTranslations("newCourse");
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [paymentType, setPaymentType] = useState<"one_time" | "recurring">("one_time");

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("orgSlug", orgSlug);
    startTransition(async () => { await createCourse(formData); });
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="title">{t("courseTitle")}</Label>
        <Input id="title" name="title" required placeholder={t("eGDigitalMarketing")} maxLength={200} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">{t("descriptionOptional")}</Label>
        <Textarea id="description" name="description" placeholder={t("whatTheStudentWill")} rows={4} maxLength={2000} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="thumbnail">{t("courseCoverOptional")}</Label>
        <Input id="thumbnail" name="thumbnail" type="file" accept="image/jpeg,image/png,image/webp" />
        <p className="text-xs text-muted-foreground">{t("jpgPngOrWebp")}</p>
      </div>

      <div className="space-y-2">
        <Label>{t("billingType")}</Label>
        <div className="flex gap-3">
          <label className={`flex flex-1 cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${paymentType === "one_time" ? "border-primary bg-primary/5" : "border-border"}`}>
            <input
              type="radio"
              name="paymentType"
              value="one_time"
              checked={paymentType === "one_time"}
              onChange={() => setPaymentType("one_time")}
              className="sr-only"
            />
            <div>
              <p className="text-sm font-medium">{t("oneTimePayment")}</p>
              <p className="text-xs text-muted-foreground">{t("lifetimeAccessAfterPurchase")}</p>
            </div>
          </label>
          <label className={`flex flex-1 cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${paymentType === "recurring" ? "border-primary bg-primary/5" : "border-border"}`}>
            <input
              type="radio"
              name="paymentType"
              value="recurring"
              checked={paymentType === "recurring"}
              onChange={() => setPaymentType("recurring")}
              className="sr-only"
            />
            <div>
              <p className="text-sm font-medium">{t("monthlySubscription")}</p>
              <p className="text-xs text-muted-foreground">{t("accessWhileActive")}</p>
            </div>
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="priceBrl">{paymentType === "recurring" ? t("monthlyPrice") : t("price")}</Label>
        <MaskedInput mask="brl" id="priceBrl" name="priceBrl" required placeholder={paymentType === "recurring" ? "47,00" : "197,00"} />
        <p className="text-xs text-muted-foreground">
          {paymentType === "recurring" ? t("recurringHint") : t("freeHint")}
        </p>
      </div>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? t("creating") : t("createCourseAndAdd")}
      </Button>
    </form>
  );
}
