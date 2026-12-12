import { emitOtelLog } from "@/lib/otel-logger";
import { otelAttributes, sanitizeContext } from "@/lib/log-fields";
import { getPostHogTelemetryProperties } from "@/lib/deployment-environment";

type LogLevel = "debug" | "info" | "warn" | "error";

interface LogContext {
  correlationId?: string;
  orgId?: string;
  conversationId?: string;
  [key: string]: unknown;
}

/**
 * One JSON line per entry (Vercel runtime logs) plus the same entry to PostHog logs (OTLP). Pass errors as objects
 * (`{ error: err }`): they are expanded with their stack. Secret-looking keys are redacted.
 */
function log(level: LogLevel, message: string, context?: LogContext) {
  const safe = context ? sanitizeContext(context) : {};
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...safe,
  };

  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else if (level === "warn") {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }

  emitOtelLog(
    level,
    message,
    otelAttributes({
      ...getPostHogTelemetryProperties(),
      ...safe,
    }),
  );
}

export const logger = {
  debug: (message: string, context?: LogContext) => log("debug", message, context),
  info: (message: string, context?: LogContext) => log("info", message, context),
  warn: (message: string, context?: LogContext) => log("warn", message, context),
  error: (message: string, context?: LogContext) => log("error", message, context),
};
