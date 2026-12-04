"use client";

import TextField, { type TextFieldProps } from "@mui/material/TextField";
import { applyMask, MASK_INPUT_MODE, MASK_PLACEHOLDER, type MaskKind } from "@/lib/masks";

type Props = Omit<TextFieldProps, "value" | "onChange"> & {
  mask: MaskKind;
  value: string;
  /** Receives the masked text. */
  onValueChange: (value: string) => void;
};

/** MUI TextField that formats while typing (phone, CPF/CNPJ, CEP, R$…). Validate with src/lib/validation.ts. */
export function MaskedTextField({ mask, value, onValueChange, placeholder, slotProps, ...rest }: Props) {
  return (
    <TextField
      {...rest}
      value={value}
      placeholder={placeholder ?? (MASK_PLACEHOLDER[mask] || undefined)}
      onChange={(e) => onValueChange(applyMask(mask, e.target.value))}
      slotProps={{
        ...slotProps,
        htmlInput: { inputMode: MASK_INPUT_MODE[mask], autoComplete: mask === "phone" ? "tel" : "off", ...(slotProps?.htmlInput as object) },
      }}
    />
  );
}
