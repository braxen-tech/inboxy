import { readConsent } from "@/lib/marketing-consent";
import { startPostHog } from "@/lib/posthog-browser";

// Browser analytics (PostHog) only for visitors who accepted cookies. Without a choice yet, the cookie notice
// (site, login and stores) starts it on "Aceitar"; see lib/posthog-browser.
if (readConsent() === "granted") startPostHog();
