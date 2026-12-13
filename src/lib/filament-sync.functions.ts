import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CustomFilament, FilamentProfile } from "./filaments";

const numberSettingSchema = z.object({
  default: z.number().finite(),
  current: z.number().finite(),
});

const profileSchema = z.object({
  printerId: z.string().min(1).max(80),
  filamentType: z.string().min(1).max(30),
  nozzleTempC: numberSettingSchema,
  bedTempC: numberSettingSchema,
  printSpeedMmS: numberSettingSchema,
  fanSpeedPercent: numberSettingSchema,
  retractionDistanceMm: numberSettingSchema,
  retractionSpeedMmS: numberSettingSchema,
  chamberTempC: numberSettingSchema.extend({ applicable: z.boolean() }),
  // Older saved profiles do not have a manufacturer.
  manufacturer: z.string().max(200).optional().default(""),
  notes: z.string().max(10000),
});

const profilesSchema = z
  .record(z.string().min(1).max(80), z.record(z.string().min(1).max(30), profileSchema))
  .refine((profiles) => Object.keys(profiles).length <= 100, "Too many printer profiles")
  .refine(
    (profiles) => Object.values(profiles).every((table) => Object.keys(table).length <= 26),
    "Too many filament profiles",
  );

const customFilamentSchema = z.object({
  name: z.string().min(1).max(30),
  needsEnclosure: z.boolean(),
  values: z.object({
    nozzleTempC: z.number().finite(),
    bedTempC: z.number().finite(),
    printSpeedMmS: z.number().finite(),
    fanSpeedPercent: z.number().finite(),
    retractionDistanceMm: z.number().finite(),
    retractionSpeedMmS: z.number().finite(),
    chamberTempC: z.number().finite().optional(),
  }),
});

const filamentSettingsSchema = z.object({
  profiles: profilesSchema,
  customFilaments: z.array(customFilamentSchema).max(20),
});

export interface RemoteFilamentSettings {
  profiles: Record<string, Record<string, FilamentProfile>>;
  customFilaments: CustomFilament[];
}

/** Reads only the signed-in user's filament settings; RLS enforces ownership. */
export const fetchFilamentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RemoteFilamentSettings | null> => {
    const { data, error } = await context.supabase
      .from("user_filament_settings")
      .select("profiles, custom_filaments")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const parsed = filamentSettingsSchema.safeParse({
      profiles: data.profiles,
      customFilaments: data.custom_filaments,
    });
    if (!parsed.success) throw new Error("Saved filament settings could not be read.");
    return {
      profiles: parsed.data.profiles,
      customFilaments: parsed.data.customFilaments.map((filament) => {
        const { chamberTempC, ...values } = filament.values;
        return {
          ...filament,
          values: {
            ...values,
            ...(chamberTempC === undefined ? {} : { chamberTempC }),
          },
        };
      }),
    };
  });

/** Saves the complete per-user filament state in one debounced upsert. */
export const pushFilamentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => filamentSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("user_filament_settings").upsert(
      {
        user_id: context.userId,
        profiles: data.profiles,
        custom_filaments: data.customFilaments,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { saved: true };
  });
