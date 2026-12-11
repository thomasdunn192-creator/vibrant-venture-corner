import { z } from "zod";

export const RECENT_RANGES = [
  { value: "dashboard", label: "Match dashboard" },
  { value: "1h", label: "Last hour" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
] as const;

/**
 * Event-count options for the recent activity list. "all" turns the count cap
 * off, falling back to RECENT_ACTIVITY_CAP so a single request still can't pull
 * an unbounded number of rows.
 */
export const RECENT_LIMITS = [10, 30, 50, 100, 250, "all"] as const;
export type RecentLimit = (typeof RECENT_LIMITS)[number];
export type RecentRange = (typeof RECENT_RANGES)[number]["value"];

/** Safety ceiling applied when the count cap is turned off ("all"). */
export const RECENT_ACTIVITY_CAP = 10000;

export const metricsInputSchema = z.object({
  range: z.enum(["24h", "7d", "30d", "all"]),
  recentRange: z.enum(["dashboard", "1h", "24h", "7d", "30d", "all"]).default("dashboard"),
  recentLimit: z
    .union([
      z.literal(10),
      z.literal(30),
      z.literal(50),
      z.literal(100),
      z.literal(250),
      z.literal("all"),
    ])
    .default(30),
});

/** Row cap to apply for an option: the chosen count, or the safety ceiling. */
export function recentLimitValue(recentLimit: RecentLimit): number {
  return recentLimit === "all" ? RECENT_ACTIVITY_CAP : recentLimit;
}

/** Display text for an option. */
export function recentLimitLabel(recentLimit: RecentLimit): string {
  return recentLimit === "all" ? "All events" : `${recentLimit} events`;
}

export function activityRangeStart(range: "1h" | "24h" | "7d" | "30d" | "all", now = Date.now()): string | null {
  if (range === "all") return null;
  const hours = range === "1h" ? 1 : range === "24h" ? 24 : range === "7d" ? 168 : 720;
  return new Date(now - hours * 60 * 60 * 1000).toISOString();
}
