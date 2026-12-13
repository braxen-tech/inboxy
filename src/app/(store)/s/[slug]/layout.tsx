import { Inter, Playfair_Display, Poppins } from "next/font/google";

// Fonts a creator can pick for headlines (Geist and Bricolage come from the root layout).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const poppins = Poppins({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-poppins", display: "swap" });
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["400", "500", "700", "800"], style: ["normal", "italic"], variable: "--font-playfair", display: "swap" });

// PostHog starts only after the visitor accepts cookies (StoreCookieConsent in the site shell).
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`min-h-screen ${inter.variable} ${poppins.variable} ${playfair.variable}`}>
      {children}
    </div>
  );
}
