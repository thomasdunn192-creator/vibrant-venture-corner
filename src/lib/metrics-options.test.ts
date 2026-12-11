// @ts-ignore -- bun provides this module at test time
import { expect, test } from "bun:test";
import {
  activityRangeStart,
  metricsInputSchema,
  recentLimitLabel,
  recentLimitValue,
  RECENT_ACTIVITY_CAP,
  RECENT_LIMITS,
} from "./metrics-options";

test("recent activity defaults to 30 events within the dashboard range", () => {
  expect(metricsInputSchema.parse({ range: "7d" })).toEqual({ range: "7d", recentRange: "dashboard", recentLimit: 30 });
});

test("recent activity accepts each offered count and rejects unbounded counts", () => {
  for (const recentLimit of RECENT_LIMITS) {
    expect(metricsInputSchema.parse({ range: "7d", recentLimit }).recentLimit).toBe(recentLimit);
  }
  expect(metricsInputSchema.safeParse({ range: "7d", recentLimit: 10000 }).success).toBe(false);
});

test("the all option removes the count cap but keeps a safety ceiling", () => {
  expect(metricsInputSchema.parse({ range: "7d", recentLimit: "all" }).recentLimit).toBe("all");
  expect(recentLimitValue("all")).toBe(RECENT_ACTIVITY_CAP);
  expect(recentLimitValue(30)).toBe(30);
  expect(recentLimitLabel("all")).toBe("All events");
  expect(recentLimitLabel(250)).toBe("250 events");
});

test("recent activity supports a time range independent of the dashboard", () => {
  expect(metricsInputSchema.parse({ range: "7d", recentRange: "1h" }).recentRange).toBe("1h");
  const now = Date.parse("2026-12-11T19:00:00Z");
  expect(activityRangeStart("1h", now)).toBe("2026-12-11T18:00:00.000Z");
  expect(activityRangeStart("24h", now)).toBe("2026-12-10T19:00:00.000Z");
  expect(activityRangeStart("7d", now)).toBe("2026-12-04T19:00:00.000Z");
  expect(activityRangeStart("30d", now)).toBe("2026-11-11T19:00:00.000Z");
  expect(activityRangeStart("all", now)).toBeNull();
});
