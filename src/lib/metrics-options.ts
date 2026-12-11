import { z } from "zod";

export const RECENT_RANGES = [
  { value: "dashboard", label: "Match dashboard" },
  { value: "1h", label: "Last hour" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
] as const;

export const RECENT_LIMITS = [10, 30, 50, 100, 250] as const;
export type RecentRange = (typeof RECENT_RANGES)[number]["value"];

export const metricsInputSchema = z.object({
  range: z.enum(["24h", "7d", "30d", "all"]),
  recentRange: z.enum(["dashboard", "1h", "24h", "7d", "30d", "all"]).default("dashboard"),
  recentLimit: z.union([z.literal(10), z.literal(30), z.literal(50), z.literal(100), z.literal(250)]).default(30),
});

export function activityRangeStart(range: "1h" | "24h" | "7d" | "30d" | "all", now = Date.now()): string | null {
  if (range === "all") return null;
  const hours = range === "1h" ? 1 : range === "24h" ? 24 : range === "7d" ? 168 : 720;
  return new Date(now - hours * 60 * 60 * 1000).toISOString();
}