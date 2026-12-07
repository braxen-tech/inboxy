/** Old Portuguese URLs → English routes (308). Used by next.config.ts. */
export const LEGACY_ROUTE_REDIRECTS = [
  { source: "/criadores", destination: "/creators", permanent: true },
  { source: "/:orgSlug/primeiros-passos", destination: "/:orgSlug/getting-started", permanent: true },
  { source: "/:orgSlug/inicio", destination: "/:orgSlug/home", permanent: true },
];
