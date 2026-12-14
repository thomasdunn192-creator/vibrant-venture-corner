import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accountDeletionInput, assertAccountDeletionAllowed, selfAccountDeletionInput } from "./account-deletion";
import { pickDisplayName } from "./user-name";

export const listAdminAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ page: z.number().int().min(1).max(100000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: roles, error } = await context.supabase.from("user_roles")
      .select("role").eq("user_id", context.userId).eq("role", "admin").limit(1);
    if (error || !roles?.length) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: accounts, error: listError } = await supabaseAdmin.auth.admin.listUsers({ page: data.page, perPage: 25 });
    if (listError) throw new Error("Could not load accounts.");
    return {
      accounts: accounts.users.map((user) => ({
        id: user.id,
        name: pickDisplayName({ email: user.email, metadata: user.user_metadata }) ?? "Unnamed account",
        email: user.email ?? "",
        createdAt: user.created_at,
        isSelf: user.id === context.userId,
      })),
      hasMore: accounts.users.length === 25,
    };
  });

export const deleteAdminAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => accountDeletionInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: roles, error } = await context.supabase.from("user_roles")
      .select("role").eq("user_id", context.userId).eq("role", "admin").limit(1);
    assertAccountDeletionAllowed(!error && Boolean(roles?.length), context.userId, data.userId);
    const { removeStoredAccount } = await import("./account-cleanup.server");
    await removeStoredAccount(data.userId, true);
    return { deleted: true };
  });

/** The deletion target is always the verified caller, never a client-supplied ID. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => selfAccountDeletionInput.parse(input))
  .handler(async ({ context }) => {
    const { removeStoredAccount } = await import("./account-cleanup.server");
    // Do not ban self-service callers: they must be able to retry partial cleanup.
    await removeStoredAccount(context.userId, false);
    return { deleted: true };
  });
