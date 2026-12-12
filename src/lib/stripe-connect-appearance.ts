/** Colors of Stripe's embedded Connect components, matched to the dashboard's light and dark themes (globals.css). */
const BASE = {
  fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif",
  fontSizeBase: "14px",
  borderRadius: "8px",
};

export function stripeConnectAppearance(mode: "light" | "dark") {
  const c =
    mode === "dark"
      ? { bg: "#18181b", text: "#f2efea", muted: "#a3a09a", border: "#2a2a2e", primary: "#8c9bff", danger: "#ff7a6b", offset: "#232327" }
      : { bg: "#ffffff", text: "#0e0e10", muted: "#55524c", border: "#ddd8cf", primary: "#2340ff", danger: "#c8281c", offset: "#e8e4dd" };
  return {
    variables: {
      ...BASE,
      colorPrimary: c.primary,
      colorBackground: c.bg,
      colorText: c.text,
      colorSecondaryText: c.muted,
      colorBorder: c.border,
      colorDanger: c.danger,
      offsetBackgroundColor: c.offset,
      formBackgroundColor: c.bg,
      buttonSecondaryColorBackground: c.offset,
      buttonSecondaryColorText: c.text,
      buttonSecondaryColorBorder: c.border,
      actionPrimaryColorText: c.primary,
      actionSecondaryColorText: c.text,
    },
  };
}
