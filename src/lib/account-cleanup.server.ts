import { deleteAccountData } from "./account-deletion";

/** Shared storage-first cleanup for authorized admin and self-service callers. */
export async function removeStoredAccount(userId: string, restrictSignIn: boolean) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target, error: targetError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (targetError || !target.user) throw new Error("Account not found. Please sign in again.");
    const check = (result: { error: unknown }) => {
      if (result.error) throw new Error("Deletion did not finish. Some data may already be removed; retry deleting this account.");
    };
    await deleteAccountData({
      restrictSignIn: async () => {
        if (restrictSignIn) check(await supabaseAdmin.auth.admin.updateUserById(userId, { ban_duration: "876000h" }));
      },
      removePhotos: async () => {
        const bucket = supabaseAdmin.storage.from("chat-photos");
        // Uploads use a flat user-ID folder. Re-read the first batch after each removal.
        for (let batch = 0; batch < 1000; batch++) {
          const result = await bucket.list(userId, { limit: 100, sortBy: { column: "name", order: "asc" } });
          check(result);
          const files = result.data ?? [];
          if (!files.length) return;
          if (files.some((file) => !file.id)) throw new Error("Unexpected photo folder. Deletion stopped before removing account records.");
          check(await bucket.remove(files.map((file) => `${userId}/${file.name}`)));
        }
        throw new Error("Photo cleanup needs another attempt. Retry deleting this account.");
      },
      removeHistory: async () => { check(await supabaseAdmin.from("troubleshooting_log").delete().eq("user_id", userId)); },
      removePrinters: async () => { check(await supabaseAdmin.from("printer_profiles").delete().eq("user_id", userId)); },
      removeFilaments: async () => { check(await supabaseAdmin.from("user_filament_settings").delete().eq("user_id", userId)); },
      removeActivity: async () => { check(await supabaseAdmin.from("usage_events").delete().eq("user_id", userId)); },
      removeRoles: async () => { check(await supabaseAdmin.from("user_roles").delete().eq("user_id", userId)); },
      removeAccount: async () => { check(await supabaseAdmin.auth.admin.deleteUser(userId)); },
    });
}
