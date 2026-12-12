"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { TEMPLATE_TRAITS, type SiteTemplate } from "@/lib/store-theme";

const HeroScene = dynamic(() => import("./hero-scene"), { ssr: false });

/**
 * Mounts the 3D scene only where it pays off: desktop, motion allowed, WebGL available and the hero on screen.
 * Elsewhere the CSS fallback (.cs-hero__art) stays, so the page never waits on three.js to paint.
 */
export function Hero3D({ template, color, withPhoto = false }: { template: SiteTemplate; color: string; withPhoto?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  const enabled = TEMPLATE_TRAITS[template].scene3d !== null;
  useEffect(() => {
    if (!enabled) return;
    const ok =
      window.matchMedia("(min-width: 900px)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !!document.createElement("canvas").getContext("webgl2");
    if (!ok || !ref.current) return;
    const io = new IntersectionObserver(([e]) => setActive(e.isIntersecting), { rootMargin: "200px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div ref={ref} className="cs-hero__3d" aria-hidden>
      {active && <HeroScene template={template} color={color} withPhoto={withPhoto} />}
    </div>
  );
}
