/** Pure rules behind the store's scroll motion (src/components/store/site/use-creator-motion.ts). */

/** Nav hides once the visitor scrolls down past the hero top and comes back as soon as they scroll up. */
export function navHidden(scroll: number, direction: number, hiddenNow: boolean): boolean {
  if (scroll < 160) return false;
  if (direction === 1 && scroll > 320) return true;
  if (direction === -1) return false;
  return hiddenNow;
}

/** Skew (degrees) that follows scroll speed: Lenis velocity is px per frame; capped so text stays readable. */
export function velocitySkew(velocity: number): number {
  if (!Number.isFinite(velocity)) return 0;
  const deg = velocity * 0.12;
  return Math.max(-4, Math.min(4, Math.round(deg * 100) / 100));
}
