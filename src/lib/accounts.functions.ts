import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accountDeletionInput, assertAccountDeletionAllowed, deleteAccountData } from "./account-deletion";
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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target, error: targetError } = await supabaseAdmin.auth.admin.getUserById(data.userId);
    if (targetError || !target.user) throw new Error("Account not found. Refresh the accounts list.");
    const check = (result: { error: unknown }) => {
      if (result.error) throw new Error("Deletion did not finish. Some data may already be removed; retry deleting this account.");
    };
    await deleteAccountData({
      restrictSignIn: async () => {
        check(await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" }));
      },
      removePhotos: async () => {
        const bucket = supabaseAdmin.storage.from("chat-photos");
        // Uploads use a flat user-ID folder. Re-read the first batch after each removal.
        for (let batch = 0; batch < 1000; batch++) {
          const result = await bucket.list(data.userId, { limit: 100, sortBy: { column: "name", order: "asc" } });
          check(result);
          const files = result.data ?? [];
          if (!files.length) return;
          if (files.some((file) => !file.id)) throw new Error("Unexpected photo folder. Deletion stopped before removing account records.");
          check(await bucket.remove(files.map((file) => `${data.userId}/${file.name}`)));
        }
        throw new Error("Photo cleanup needs another attempt. Retry deleting this account.");
      },
      removeHistory: async () => { check(await supabaseAdmin.from("troubleshooting_log").delete().eq("user_id", data.userId)); },
      removePrinters: async () => { check(await supabaseAdmin.from("printer_profiles").delete().eq("user_id", data.userId)); },
      removeFilaments: async () => { check(await supabaseAdmin.from("user_filament_settings").delete().eq("user_id", data.userId)); },
      removeActivity: async () => { check(await supabaseAdmin.from("usage_events").delete().eq("user_id", data.userId)); },
      removeRoles: async () => { check(await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId)); },
      removeAccount: async () => { check(await supabaseAdmin.auth.admin.deleteUser(data.userId)); },
    });
    return { deleted: true };
  });