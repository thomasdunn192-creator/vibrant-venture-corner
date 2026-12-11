import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { pickDisplayName } from "./user-name";

/**
 * Resolves the signed-in user for the current request, or null when anonymous.
 * The token is verified server-side; clients cannot assert an identity.
 */
export async function getVerifiedUserId(): Promise<string | null> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;

  const authHeader = getRequest()?.headers?.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice("Bearer ".length).trim();
  if (token.split(".").length !== 3) return null;

  try {
    const supabase = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
            headers.delete("Authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    const { data, error } = await supabase.auth.getClaims(token);
    const sub = data?.claims?.sub;
    if (error || typeof sub !== "string") return null;
    return sub;
  } catch {
    return null;
  }
}

const AUTH_PAGE_SIZE = 1000;
const AUTH_MAX_PAGES = 10;

/**
 * Resolves display names for the given account ids from the auth store, using
 * the service-role client (admins only ever see the result, via getUsageMetrics).
 * Names are never written to usage_events — this is a read-time lookup.
 */
export async function getDisplayNames(userIds: string[]): Promise<Record<string, string>> {
  const wanted = new Set(userIds.filter(Boolean));
  if (wanted.size === 0) return {};

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const names: Record<string, string> = {};

  for (let page = 1; page <= AUTH_MAX_PAGES; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: AUTH_PAGE_SIZE,
    });
    if (error || !data?.users) break;

    for (const user of data.users) {
      if (!wanted.has(user.id)) continue;
      const name = pickDisplayName({ email: user.email, metadata: user.user_metadata });
      if (name) names[user.id] = name;
    }

    if (data.users.length < AUTH_PAGE_SIZE) break;
    if (Object.keys(names).length === wanted.size) break;
  }

  return names;
}
