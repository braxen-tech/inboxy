import { describe, expect, it } from "vitest";
import { checkoutBrandingFromStore } from "@/lib/checkout-branding";
import { DEFAULT_STORE_THEME } from "@/lib/store-theme";

describe("checkoutBrandingFromStore", () => {
  it("carries a pink store into Checkout", () => {
    const b = checkoutBrandingFromStore({
      theme: { ...DEFAULT_STORE_THEME, backgroundColor: "#FDE2EC", primaryColor: "#e91e63", fontFamily: "poppins", borderRadius: "full" },
      displayName: " Loja da Ju ",
      photoUrl: "https://cdn.example.com/ju.jpg",
    });
    expect(b).toEqual({
      displayName: "Loja da Ju",
      backgroundColor: "#fde2ec",
      buttonColor: "#e91e63",
      fontFamily: "montserrat",
      borderStyle: "pill",
      iconUrl: "https://cdn.example.com/ju.jpg",
    });
  });

  it("expands short hex and skips invalid colors and non-https photos", () => {
    const b = checkoutBrandingFromStore({
      theme: { ...DEFAULT_STORE_THEME, backgroundColor: "#fff", primaryColor: "rosa" },
      photoUrl: "http://insecure.example.com/a.jpg",
    });
    expect(b.backgroundColor).toBe("#ffffff");
    expect(b.buttonColor).toBeUndefined();
    expect(b.iconUrl).toBeUndefined();
    expect(b.displayName).toBeUndefined();
  });

  it("leaves the button to Stripe when it would blend into the background", () => {
    const b = checkoutBrandingFromStore({ theme: { ...DEFAULT_STORE_THEME, backgroundColor: "#fafafa", primaryColor: "#ffffff" } });
    expect(b.buttonColor).toBeUndefined();
  });
});
