import { ImageResponse } from "next/og";

export const alt = "Inboxy para criadores: venda cursos, e-books e mentorias";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share image for /creators (WhatsApp, Instagram, Facebook previews and ads). */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#f2efea", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, fontWeight: 700, color: "#0e0e10" }}>
          <div style={{ width: 52, height: 52, borderRadius: 14, background: "#2340ff", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30 }}>i</div>
          Inboxy para criadores
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 120, fontWeight: 900, lineHeight: 0.9, letterSpacing: -5, color: "#0e0e10" }}>
          <span>Venda.</span>
          <span>Entregue.</span>
          <span style={{ color: "#2340ff" }}>Cresça.</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 30, color: "#55524c" }}>
          <span>Cursos · e-books · mentorias · assinaturas</span>
          <span style={{ background: "#ffd43b", color: "#0e0e10", padding: "12px 24px", borderRadius: 99, fontWeight: 700, border: "3px solid #0e0e10" }}>14 dias grátis</span>
        </div>
      </div>
    ),
    size,
  );
}
