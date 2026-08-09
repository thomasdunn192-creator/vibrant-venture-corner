import { getRequestIP } from "@tanstack/react-start/server";

/** Requests allowed per window, per caller (user id, or hashed IP for guests). */
export const CHAT_RATE_LIMIT_MAX = 30;
/** Rate limit window in minutes. */
export const CHAT_RATE_LIMIT_WINDOW_MINUTES = 5;

/**
 * Salted SHA-256 hash of the caller's IP. The salt is a server-only secret so
 * the stored value cannot be reversed back to an address. This value is written
 * to usage_events.ip_hash and is only ever read to count recent requests —
 * it must never be surfaced in the admin dashboard or CSV exports.
 */
export async function hashClientIp(): Promise<string | null> {
  let ip: string | null = null;
  try {
    ip = getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    ip = null;
  }
  if (!ip) return null;

  const salt =
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? process.env["LOVABLE_API_KEY"] ?? "printops-static-salt";
  const bytes = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Best-effort throttle for paid AI chat calls. Counts chat_response_received
 * events logged in the recent window for this caller using the existing
 * usage_events table. Concurrent bursts can slip through by design; this exists
 * to stop runaway/abusive usage, not to be a precise quota.
 */
export async function assertChatRateLimit(): Promise<void> {
  const { getVerifiedUserId } = await import("./analytics.server");
  const userId = await getVerifiedUserId();
  const ipHash = userId ? null : await hashClientIp();

  // No identifier at all: nothing to key a limit on, allow the request.
  if (!userId && !ipHash) return;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const since = new Date(
    Date.now() - CHAT_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  ).toISOString();

  let query = supabaseAdmin
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("event_name", "chat_response_received")
    .gte("created_at", since);

  query = userId ? query.eq("user_id", userId) : query.eq("ip_hash", ipHash!);

  const { count, error } = await query;
  if (error) {
    // Never block chat because the throttle check itself failed.
    console.error("chat rate limit check failed", error.message);
    return;
  }

  if ((count ?? 0) > CHAT_RATE_LIMIT_MAX) {
    throw new Error(
      `Too many AI requests. You've sent more than ${CHAT_RATE_LIMIT_MAX} messages in the last ${CHAT_RATE_LIMIT_WINDOW_MINUTES} minutes — please wait a few minutes and try again.`,
    );
  }
}
