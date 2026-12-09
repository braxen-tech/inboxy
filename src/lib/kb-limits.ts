import { isPlanId, type PlanId } from "@/lib/plans";

export interface KbPlanLimits {
  maxFiles: number;
  maxTotalBytes: number;
}

export const KB_PLAN_LIMITS: Record<PlanId, KbPlanLimits> = {
  agenda: { maxFiles: 3, maxTotalBytes: 10 * 1024 * 1024 },
  starter: { maxFiles: 5, maxTotalBytes: 25 * 1024 * 1024 },
  professional: { maxFiles: 20, maxTotalBytes: 100 * 1024 * 1024 },
  business: { maxFiles: 50, maxTotalBytes: 500 * 1024 * 1024 },
  byok: { maxFiles: 20, maxTotalBytes: 100 * 1024 * 1024 },
  creator_store: { maxFiles: 3, maxTotalBytes: 10 * 1024 * 1024 },
  creator_courses: { maxFiles: 10, maxTotalBytes: 50 * 1024 * 1024 },
};

export function getKbPlanLimits(plan: string | null | undefined): KbPlanLimits {
  return isPlanId(plan) ? KB_PLAN_LIMITS[plan] : KB_PLAN_LIMITS.starter;
}
