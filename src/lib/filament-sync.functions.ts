import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CustomFilament, FilamentProfile } from "./filaments";
import {
  SYNC_MANUFACTURER_MAX,
  SYNC_MAX_PRINTERS,
  SYNC_NOTES_MAX,
  type FilamentSyncState,
} from "./filament-sync-state";

const numberSettingSchema = z.object({
  default: z.number().finite(),
  current: z.number().finite(),
});
const updatedAt = z.number().finite().nonnegative().optional();

const baseProfile = {
  printerId: z.string().min(1).max(80),
  filamentType: z.string().min(1).max(30),
  nozzleTempC: numberSettingSchema,
  bedTempC: numberSettingSchema,
  printSpeedMmS: numberSettingSchema,
  fanSpeedPercent: numberSettingSchema,
  retractionDistanceMm: numberSettingSchema,
  retractionSpeedMmS: numberSettingSchema,
  chamberTempC: numberSettingSchema.extend({ applicable: z.boolean() }),
  updatedAt,
};

/** Uploads must fit the account limits. */
const writeProfileSchema = z.object({
  ...baseProfile,
  manufacturer: z
    .string()
    .max(SYNC_MANUFACTURER_MAX, `Manufacturer names can be at most ${SYNC_MANUFACTURER_MAX} characters.`)
    .optional()
    .default(""),
  notes: z.string().max(SYNC_NOTES_MAX, "Notes can be at most 2,000 characters."),
});

/** Older saved rows may exceed today's limits; shorten text instead of dropping profiles. */
const readProfileSchema = z.object({
  ...baseProfile,
  manufacturer: z
    .string()
    .optional()
    .default("")
    .transform((v) => v.slice(0, SYNC_MANUFACTURER_MAX)),
  notes: z
    .string()
    .default("")
    .transform((v) => v.slice(0, SYNC_NOTES_MAX)),
});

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
  updatedAt,
});

const deletionsSchema = z
  .record(z.string().min(1).max(30), z.number().finite())
  .refine((d) => Object.keys(d).length <= 200, "Too many deleted filaments recorded.");

export const filamentSettingsWriteSchema = z.object({
  profiles: z
    .record(z.string().min(1).max(80), z.record(z.string().min(1).max(30), writeProfileSchema))
    .refine(
      (p) => Object.keys(p).length <= SYNC_MAX_PRINTERS,
      `Filament settings can include at most ${SYNC_MAX_PRINTERS} printers per account.`,
    )
    .refine(
      (p) => Object.values(p).every((t) => Object.keys(t).length <= 26),
      "Too many filament profiles for one printer.",
    ),
  customFilaments: z.array(customFilamentSchema).max(20, "At most 20 custom filaments can sync."),
  deletedCustomFilaments: deletionsSchema.optional().default({}),
});

export const filamentSettingsReadSchema = z.object({
  profiles: z.record(z.string(), z.record(z.string(), readProfileSchema)),
  customFilaments: z.array(customFilamentSchema),
  deletedCustomFilaments: z.record(z.string(), z.number().finite()).catch({}),
});

/** Rebuilds parsed data without explicit undefined values. */
function toState(data: z.infer<typeof filamentSettingsReadSchema>): FilamentSyncState {
  return {
    profiles: data.profiles as Record<string, Record<string, FilamentProfile>>,
    customFilaments: data.customFilaments.map((filament) => {
      const { chamberTempC, ...values } = filament.values;
      const { updatedAt: at, ...rest } = filament;
      return {
        ...rest,
        ...(at === undefined ? {} : { updatedAt: at }),
        values: { ...values, ...(chamberTempC === undefined ? {} : { chamberTempC }) },
      } as CustomFilament;
    }),
    deletedCustomFilaments: data.deletedCustomFilaments,
  };
}

/** Reads only the signed-in user's filament settings; RLS enforces ownership. */
export const fetchFilamentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FilamentSyncState | null> => {
    const { data, error } = await context.supabase
      .from("user_filament_settings")
      .select("profiles, custom_filaments, deleted_custom_filaments")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const parsed = filamentSettingsReadSchema.safeParse({
      profiles: data.profiles,
      customFilaments: data.custom_filaments,
      deletedCustomFilaments: data.deleted_custom_filaments ?? {},
    });
    if (!parsed.success) throw new Error("Saved filament settings could not be read.");
    return toState(parsed.data);
  });

/** Saves the complete per-user filament state in one upsert. */
export const pushFilamentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => {
    const parsed = filamentSettingsWriteSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Filament settings are too large to sync.");
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("user_filament_settings").upsert(
      {
        user_id: context.userId,
        profiles: data.profiles,
        custom_filaments: data.customFilaments,
        deleted_custom_filaments: data.deletedCustomFilaments,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { saved: true };
  });
