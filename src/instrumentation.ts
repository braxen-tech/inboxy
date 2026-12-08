import type { Instrumentation } from "next";

export function register() {}

/**
 * Unhandled errors in server components, server actions, route handlers and middleware.
 * Without this they only reach the Vercel runtime log; here they also go to PostHog (logs + exceptions).
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const err = error as Error & { digest?: string };
  const details = {
    path: request.path.split("?")[0],
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
    digest: err.digest,
    error: String(err?.message ?? err).slice(0, 500),
  };
  try {
    const { logger } = await import("@/lib/logger");
    const { captureServerException } = await import("@/lib/posthog-server");
    const { flushPostHogTelemetry } = await import("@/lib/posthog-telemetry");
    logger.error("Unhandled request error", details);
    captureServerException(err, details);
    await flushPostHogTelemetry();
  } catch {
    // Telemetry must never turn one error into two.
  }
};
