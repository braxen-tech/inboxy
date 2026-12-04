"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { applyMask, maskStoredValue, MASK_INPUT_MODE, MASK_PLACEHOLDER, type MaskKind } from "@/lib/masks";

type Props = Omit<React.ComponentProps<"input">, "type" | "onChange" | "value" | "defaultValue"> & {
  mask: MaskKind;
  /** Controlled value (masked text). Leave out for an uncontrolled field read from FormData. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};

/** Input that formats while typing. Works controlled (value + onValueChange) or inside a FormData form. */
export function MaskedInput({ mask, value, defaultValue, onValueChange, placeholder, ...rest }: Props) {
  const [inner, setInner] = React.useState(() => maskStoredValue(mask, defaultValue));
  const shown = value ?? inner;
  return (
    <Input
      {...rest}
      type="text"
      inputMode={MASK_INPUT_MODE[mask]}
      placeholder={placeholder ?? (MASK_PLACEHOLDER[mask] || undefined)}
      value={shown}
      onChange={(e) => {
        const next = applyMask(mask, e.target.value);
        if (value === undefined) setInner(next);
        onValueChange?.(next);
      }}
    />
  );
}
