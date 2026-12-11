/**
 * Browser-safe helper: turn an account's identity hints into the label shown
 * in admin usage metrics. No raw auth data is ever stored in usage_events —
 * names are resolved at read time, for admins only.
 */
export interface IdentityHints {
  email?: string | null | undefined;
  metadata?: Record<string, unknown> | null | undefined;
}

/** Metadata keys that hold a human-readable name, in preference order. */
const NAME_KEYS = ["full_name", "name", "preferred_username", "user_name"] as const;

/** Best available label for an account: OAuth name first, then email. */
export function pickDisplayName({ email, metadata }: IdentityHints): string | null {
  for (const key of NAME_KEYS) {
    const value = metadata?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const trimmedEmail = email?.trim();
  return trimmedEmail || null;
}
