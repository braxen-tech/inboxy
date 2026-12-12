"use client";

import { useEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { TEMPLATE_TRAITS, type SiteTemplate } from "@/lib/store-theme";

/**
 * Scroll motion of the creator's site. Shared effects run on every template; each template adds its signature:
 * Editorial = character reveals and image wipes, Noite = pinned horizontal offers and a glow that follows the
 * mouse, Estúdio = stacked cards and a velocity marquee. With prefers-reduced-motion nothing moves.
 */
export function useCreatorMotion(rootRef: RefObject<HTMLDivElement | null>, template: SiteTemplate, still = false) {
  useEffect(() => {
    const fx = TEMPLATE_TRAITS[template].motion;
    const root = rootRef.current;
    if (!root) return;
    const $$ = <T extends Element = HTMLElement>(s: string) => Array.from(root.querySelectorAll<T>(s));

    if (still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.classList.add("cs--still");
      return;
    }
    root.classList.add("cs--motion");
    gsap.registerPlugin(ScrollTrigger);

    // Split headline text into characters (keeps inner elements such as <em>).
    const split = (el: Element) => {
      const walk = (node: Node) => {
        Array.from(node.childNodes).forEach((n) => {
          if (n.nodeType === Node.TEXT_NODE) {
            const frag = document.createDocumentFragment();
            for (const word of (n.textContent ?? "").split(/(\s+)/)) {
              if (!word) continue;
              if (/^\s+$/.test(word)) {
                frag.appendChild(document.createTextNode(" "));
                continue;
              }
              const w = document.createElement("span");
              w.className = "cs-w";
              for (const c of word) {
                const s = document.createElement("span");
                s.className = "cs-ch";
                s.textContent = c;
                w.appendChild(s);
              }
              frag.appendChild(w);
            }
            n.parentNode?.replaceChild(frag, n);
          } else if (n.nodeType === Node.ELEMENT_NODE) walk(n);
        });
      };
      walk(el);
    };
    $$(".cs-split").forEach((el) => {
      if (!el.dataset.split) {
        split(el);
        el.dataset.split = "1";
      }
    });

    const lenis = new Lenis({ lerp: 0.09 });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const onAnchor = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
      const id = a?.getAttribute("href") ?? "";
      const target = id.length > 1 ? root.querySelector(id) : null;
      if (!target) return;
      e.preventDefault();
      lenis.scrollTo(target as HTMLElement, { duration: 1.2, offset: -24 });
    };
    root.addEventListener("click", onAnchor);

    const desktop = window.matchMedia("(min-width: 900px)").matches;
    const ctx = gsap.context(() => {
      // Hero headline: characters rise in.
      gsap.from(".cs-hero .cs-ch", {
        yPercent: 110,
        opacity: 0,
        duration: 0.9,
        ease: "expo.out",
        stagger: fx.revealStagger === "slow" ? 0.018 : 0.012,
        delay: 0.1,
      });
      gsap.from(".cs-hero [data-rise]", { y: 24, opacity: 0, duration: 0.9, ease: "expo.out", stagger: 0.08, delay: 0.35 });

      // Section titles and blocks fade up as they enter.
      $$(".cs-reveal").forEach((el) => {
        gsap.from(el, {
          y: 40,
          opacity: 0,
          duration: 1,
          ease: "expo.out",
          scrollTrigger: { trigger: el, start: "top 88%" },
        });
      });
      $$(".cs-title .cs-ch").length &&
        $$(".cs-title").forEach((t) =>
          gsap.from(t.querySelectorAll(".cs-ch"), {
            yPercent: 100,
            opacity: 0,
            stagger: 0.012,
            duration: 0.8,
            ease: "expo.out",
            scrollTrigger: { trigger: t, start: "top 85%" },
          }),
        );

      // Parallax on anything marked with data-speed.
      $$("[data-speed]").forEach((el) => {
        const speed = Number(el.dataset.speed) || 0.2;
        gsap.to(el, {
          yPercent: -speed * 100,
          ease: "none",
          scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
        });
      });

      // Image wipes (Editorial uses them on every image, the others on the about photo).
      $$(".cs-wipe").forEach((el) => {
        gsap.fromTo(
          el,
          { clipPath: "inset(18% 12% 18% 12% round 24px)" },
          {
            clipPath: "inset(0% 0% 0% 0% round 24px)",
            ease: "none",
            scrollTrigger: { trigger: el, start: "top 90%", end: "top 40%", scrub: true },
          },
        );
      });

      // Noite: offers slide horizontally while the section stays pinned.
      if (fx.pinnedOffers && desktop) {
        const track = root.querySelector<HTMLElement>(".cs-hscroll__track");
        const wrap = root.querySelector<HTMLElement>(".cs-hscroll");
        if (track && wrap && track.scrollWidth > window.innerWidth) {
          gsap.to(track, {
            x: () => -(track.scrollWidth - window.innerWidth + 64),
            ease: "none",
            scrollTrigger: {
              trigger: wrap,
              start: "top top",
              end: () => `+=${track.scrollWidth - window.innerWidth + 64}`,
              pin: true,
              scrub: 0.6,
              invalidateOnRefresh: true,
            },
          });
        }
      }

      // Estúdio: each offer card sticks and shrinks as the next one arrives.
      if (fx.stackedCards) {
        const cards = $$(".cs-stack__card");
        cards.forEach((card, i) => {
          if (i === cards.length - 1) return;
          gsap.to(card, {
            scale: 0.92,
            rotate: i % 2 ? 1.5 : -1.5,
            filter: "brightness(0.92)",
            ease: "none",
            scrollTrigger: { trigger: cards[i + 1], start: "top bottom", end: "top 20%", scrub: true },
          });
        });
      }

      // Marquee: loops forever and speeds up with scroll velocity.
      $$(".cs-marquee__track").forEach((track) => {
        const loop = gsap.to(track, { xPercent: -50, ease: "none", duration: 28, repeat: -1 });
        ScrollTrigger.create({
          onUpdate: (self) => {
            const v = Math.min(Math.abs(self.getVelocity()) / 400, 6);
            gsap.to(loop, { timeScale: 1 + v, duration: 0.2, overwrite: true });
            gsap.to(loop, { timeScale: 1, duration: 1.2, delay: 0.2 });
          },
        });
      });
    }, root);

    // Noite: the glow follows the pointer (CSS variables, no re-render).
    const onMove = (e: PointerEvent) => {
      root.style.setProperty("--mx", `${(e.clientX / window.innerWidth) * 100}%`);
      root.style.setProperty("--my", `${(e.clientY / window.innerHeight) * 100}%`);
    };
    if (fx.pointerGlow) window.addEventListener("pointermove", onMove, { passive: true });

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("load", refresh);
      root.removeEventListener("click", onAnchor);
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [rootRef, template, still]);
}
