"use client";

import { useEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { TEMPLATE_TRAITS, type SiteTemplate } from "@/lib/store-theme";
import { navHidden, velocitySkew } from "@/lib/scroll-motion";

/**
 * Scroll motion of the creator's site (Lenis + GSAP). Shared on every template:
 * - Lenis: smooth scroll, anchor links with the nav offset, nested carousels scroll natively, progress bar,
 *   nav that hides going down and returns going up, "back to top", velocity read by the effects below.
 * - GSAP: masked SplitText reveals (hero on load, titles on scroll, footer name scrubbed), batched fade-ups so
 *   things entering together stagger, offer cards rising in, image wipes, data-speed parallax, a skew that follows
 *   scroll speed, magnetic primary buttons (mouse only).
 * Template signatures: Editorial = slow letters, Noite = pinned horizontal offers + glow following the mouse,
 * Estúdio = stacked cards. With prefers-reduced-motion or in the editor (`still`) nothing moves.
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
    gsap.registerPlugin(ScrollTrigger, SplitText);

    const nav = root.querySelector<HTMLElement>(".cs-nav");
    const navOffset = -((nav?.offsetHeight ?? 0) + 28);
    const lenis = new Lenis({
      lerp: 0.09,
      autoRaf: false,
      anchors: { offset: navOffset, duration: 1.2 },
      allowNestedScroll: true,
      stopInertiaOnNavigate: true,
    });
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const setProgress = gsap.quickSetter(root, "--cs-progress");
    const skewTargets = $$(".cs-marquee, .cs-card__media, .cs-about__photo");
    const skewTo = skewTargets.length ? gsap.quickTo(skewTargets, "skewY", { duration: 0.5, ease: "power3" }) : null;
    let navIsHidden = false;
    lenis.on("scroll", (l: Lenis) => {
      ScrollTrigger.update();
      setProgress(l.progress);
      skewTo?.(velocitySkew(l.velocity));
      const hide = navHidden(l.scroll, l.direction, navIsHidden) && !nav?.matches(":focus-within, :hover");
      if (hide !== navIsHidden) {
        navIsHidden = hide;
        root.classList.toggle("cs--nav-hidden", hide);
      }
    });

    const onTop = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-scroll-top]")) return;
      e.preventDefault();
      lenis.scrollTo(0, { duration: 1.4 });
    };
    root.addEventListener("click", onTop);

    const splits: SplitText[] = [];
    const split = (el: Element, onSplit: (s: SplitText) => gsap.core.Animation) =>
      splits.push(SplitText.create(el, { type: "words,chars", mask: "words", wordsClass: "cs-sw", autoSplit: true, onSplit }));

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      // Hero headline: letters rise out of a mask on load, then the rest follows.
      root.querySelectorAll(".cs-hero .cs-split").forEach((el) =>
        split(el, (s) =>
          gsap.from(s.chars, {
            yPercent: 110,
            duration: 0.9,
            ease: "expo.out",
            stagger: fx.revealStagger === "slow" ? 0.018 : 0.012,
            delay: 0.1,
          }),
        ),
      );
      // Hand-drawn underline on *highlighted* words: drawn after the letters land.
      const hand = $$(".cs-hand__line path");
      if (hand.length) gsap.from(hand, { strokeDashoffset: 1, duration: 0.9, ease: "power2.inOut", delay: 0.75 });
      gsap.from(".cs-hero [data-rise]", { y: 24, autoAlpha: 0, duration: 0.9, ease: "expo.out", stagger: 0.08, delay: 0.35 });

      // Section titles: letters rise when the title enters.
      $$(".cs-split").forEach((el) => {
        if (el.closest(".cs-hero")) return;
        split(el, (s) =>
          gsap.from(s.chars, {
            yPercent: 100,
            stagger: 0.012,
            duration: 0.8,
            ease: "expo.out",
            scrollTrigger: { trigger: el, start: "top 85%" },
          }),
        );
      });

      // Footer name: letters follow the scroll in.
      const big = root.querySelector(".cs-footer__big");
      if (big) {
        big.classList.remove("cs-reveal");
        split(big, (s) =>
          gsap.from(s.chars, {
            yPercent: 100,
            stagger: 0.02,
            ease: "none",
            scrollTrigger: { trigger: big, start: "top bottom", end: "bottom 85%", scrub: true },
          }),
        );
      }

      // Blocks fade up; those entering together stagger.
      gsap.set(".cs-reveal", { y: 40, autoAlpha: 0 });
      ScrollTrigger.batch(".cs-reveal", {
        start: "top 90%",
        once: true,
        onEnter: (els) => gsap.to(els, { y: 0, autoAlpha: 1, duration: 1, ease: "expo.out", stagger: 0.08, overwrite: true }),
      });

      // Offer cards rise in (not where the template already moves them).
      const cardSel = ".cs-offers .cs-card:not(.cs-stack__card)";
      ScrollTrigger.batch(cardSel, {
        start: "top 92%",
        once: true,
        onEnter: (els) =>
          gsap.fromTo(els, { y: 60, scale: 0.96, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.9, ease: "expo.out", stagger: 0.1 }),
      });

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

      // Marquee: loops forever and speeds up with Lenis velocity.
      const loops = $$(".cs-marquee__track").map((track) => gsap.to(track, { xPercent: -50, ease: "none", duration: 28, repeat: -1 }));
      if (loops.length) {
        lenis.on("scroll", (l: Lenis) => {
          const boost = 1 + Math.min(Math.abs(l.velocity) / 8, 6);
          loops.forEach((loop) => gsap.to(loop, { timeScale: boost, duration: 0.2, overwrite: true, onComplete: () => void gsap.to(loop, { timeScale: 1, duration: 1.2 }) }));
        });
      }

      // Desktop only: pinned horizontal offers (Noite) and magnetic primary buttons.
      mm.add("(min-width: 900px) and (pointer: fine)", () => {
        if (fx.pinnedOffers) {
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

        const offs = $$(".cs-btn--primary").map((btn) => {
          const x = gsap.quickTo(btn, "x", { duration: 0.4, ease: "power3" });
          const y = gsap.quickTo(btn, "y", { duration: 0.4, ease: "power3" });
          const move = (e: PointerEvent) => {
            const r = btn.getBoundingClientRect();
            x((e.clientX - (r.left + r.width / 2)) * 0.25);
            y((e.clientY - (r.top + r.height / 2)) * 0.35);
          };
          const leave = () => {
            x(0);
            y(0);
          };
          btn.addEventListener("pointermove", move);
          btn.addEventListener("pointerleave", leave);
          return () => {
            btn.removeEventListener("pointermove", move);
            btn.removeEventListener("pointerleave", leave);
          };
        });
        return () => offs.forEach((off) => off());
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
    document.fonts?.ready.then(refresh);

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("load", refresh);
      root.removeEventListener("click", onTop);
      root.classList.remove("cs--nav-hidden");
      mm.revert();
      ctx.revert();
      splits.forEach((s) => s.revert());
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [rootRef, template, still]);
}
