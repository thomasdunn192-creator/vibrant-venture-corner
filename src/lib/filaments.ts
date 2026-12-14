import type { PrinterId } from "./printers";

export const FILAMENT_TYPES = [
  "PLA",
  "PETG",
  "ABS",
  "ASA",
  "TPU",
  "Nylon",
] as const;

export type BuiltInFilamentType = (typeof FILAMENT_TYPES)[number];
/** Built-in names plus any user-created filament name. */
export type FilamentType = string;

export const MAX_CUSTOM_FILAMENTS = 20;
export const CUSTOM_FILAMENT_NAME_MAX = 30;

/** Object prototype keys cannot safely be used as filament profile names. */
export const RESERVED_CUSTOM_FILAMENT_NAMES = [
  "constructor",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "isPrototypeOf",
  "propertyIsEnumerable",
  "toLocaleString",
  "prototype",
  "__proto__",
] as const;

export function isReservedCustomFilamentName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return RESERVED_CUSTOM_FILAMENT_NAMES.some((reserved) => reserved.toLowerCase() === lower);
}

/** Built-ins that warp or crack without an enclosure. */
const ENCLOSURE_BUILT_INS: readonly string[] = ["ABS", "ASA", "Nylon"];

export interface FilamentValues {
  nozzleTempC: number;
  bedTempC: number;
  printSpeedMmS: number;
  fanSpeedPercent: number;
  retractionDistanceMm: number;
  retractionSpeedMmS: number;
  chamberTempC?: number;
}

export interface CustomFilament {
  name: string;
  needsEnclosure: boolean;
  values: FilamentValues;
  /** When the user last created or edited it (ms); missing on older saves. */
  updatedAt?: number;
}

/** Shared min/max for every filament number field. */
export const FIELD_LIMITS: Record<keyof FilamentValues, { min: number; max: number }> = {
  nozzleTempC: { min: 150, max: 350 },
  bedTempC: { min: 0, max: 150 },
  printSpeedMmS: { min: 5, max: 600 },
  fanSpeedPercent: { min: 0, max: 100 },
  retractionDistanceMm: { min: 0, max: 10 },
  retractionSpeedMmS: { min: 5, max: 100 },
  chamberTempC: { min: 0, max: 80 },
};

export function isBuiltInFilament(type: string): type is BuiltInFilamentType {
  return (FILAMENT_TYPES as readonly string[]).includes(type);
}

/** Analytics never receives custom names. */
export function analyticsFilamentLabel(type: string | undefined): string | undefined {
  if (type === undefined) return undefined;
  return isBuiltInFilament(type) ? type : "Custom";
}

export function filamentNeedsEnclosure(type: string, customFilaments: CustomFilament[] = []): boolean {
  if (isBuiltInFilament(type)) return ENCLOSURE_BUILT_INS.includes(type);
  return customFilaments.find((f) => f.name === type)?.needsEnclosure ?? false;
}

/** Returns an error message, or null when the name is acceptable. */
export function validateCustomFilamentName(raw: string, existing: string[]): string | null {
  const name = raw.trim();
  if (name.length === 0) return "Enter a name.";
  if (name.length > CUSTOM_FILAMENT_NAME_MAX) return `Keep the name to ${CUSTOM_FILAMENT_NAME_MAX} characters or fewer.`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return "The name can't contain line breaks or control characters.";
  if (isReservedCustomFilamentName(name)) {
    return "That name is reserved. Choose a different filament name.";
  }
  const lower = name.toLowerCase();
  if (existing.some((n) => n.toLowerCase() === lower)) return "A filament with that name already exists.";
  return null;
}

export function validateFilamentValue(field: keyof FilamentValues, value: number): string | null {
  const { min, max } = FIELD_LIMITS[field];
  if (!Number.isFinite(value)) return "Enter a number.";
  if (value < min || value > max) return `Must be between ${min} and ${max}.`;
  return null;
}

export function profileToValues(profile: FilamentProfile): FilamentValues {
  return {
    nozzleTempC: profile.nozzleTempC.current,
    bedTempC: profile.bedTempC.current,
    printSpeedMmS: profile.printSpeedMmS.current,
    fanSpeedPercent: profile.fanSpeedPercent.current,
    retractionDistanceMm: profile.retractionDistanceMm.current,
    retractionSpeedMmS: profile.retractionSpeedMmS.current,
    ...(profile.chamberTempC.applicable ? { chamberTempC: profile.chamberTempC.current } : {}),
  };
}

export interface NumberSetting {
  default: number;
  current: number;
}

export interface OptionalNumberSetting extends NumberSetting {
  applicable: boolean;
}

export interface FilamentProfile {
  printerId: PrinterId;
  filamentType: FilamentType;
  nozzleTempC: NumberSetting;
  bedTempC: NumberSetting;
  printSpeedMmS: NumberSetting;
  fanSpeedPercent: NumberSetting;
  retractionDistanceMm: NumberSetting;
  retractionSpeedMmS: NumberSetting;
  chamberTempC: OptionalNumberSetting;
  /** Optional for compatibility with profiles saved before this field existed. */
  manufacturer?: string;
  notes: string;
  /** When the user last edited it (ms); missing means untouched or saved before timestamps. */
  updatedAt?: number;
}

export function createDefaultProfile(
  printerId: PrinterId,
  filamentType: FilamentType,
  values: FilamentValues,
): FilamentProfile {
  return {
    printerId,
    filamentType,
    nozzleTempC: { default: values.nozzleTempC, current: values.nozzleTempC },
    bedTempC: { default: values.bedTempC, current: values.bedTempC },
    printSpeedMmS: { default: values.printSpeedMmS, current: values.printSpeedMmS },
    fanSpeedPercent: { default: values.fanSpeedPercent, current: values.fanSpeedPercent },
    retractionDistanceMm: { default: values.retractionDistanceMm, current: values.retractionDistanceMm },
    retractionSpeedMmS: { default: values.retractionSpeedMmS, current: values.retractionSpeedMmS },
    chamberTempC: {
      default: values.chamberTempC ?? 0,
      current: values.chamberTempC ?? 0,
      applicable: values.chamberTempC !== undefined,
    },
    manufacturer: "",
    notes: "",
  };
}

export const DEFAULT_PROFILES: Record<PrinterId, Record<BuiltInFilamentType, FilamentProfile>> = {
  // Conservative starting points, not manufacturer-certified material presets.
  // Keep the chamber off for PLA, PETG and TPU; warm it for warp-prone materials.
  "visionminer-22-idex": {
    PLA: createDefaultProfile("visionminer-22-idex", "PLA", {
      nozzleTempC: 210, bedTempC: 60, printSpeedMmS: 60,
      fanSpeedPercent: 100, retractionDistanceMm: 0.6, retractionSpeedMmS: 35,
      chamberTempC: 0,
    }),
    PETG: createDefaultProfile("visionminer-22-idex", "PETG", {
      nozzleTempC: 240, bedTempC: 80, printSpeedMmS: 45,
      fanSpeedPercent: 40, retractionDistanceMm: 0.8, retractionSpeedMmS: 30,
      chamberTempC: 0,
    }),
    ABS: createDefaultProfile("visionminer-22-idex", "ABS", {
      nozzleTempC: 250, bedTempC: 100, printSpeedMmS: 50,
      fanSpeedPercent: 10, retractionDistanceMm: 0.6, retractionSpeedMmS: 35,
      chamberTempC: 50,
    }),
    ASA: createDefaultProfile("visionminer-22-idex", "ASA", {
      nozzleTempC: 255, bedTempC: 100, printSpeedMmS: 50,
      fanSpeedPercent: 10, retractionDistanceMm: 0.6, retractionSpeedMmS: 35,
      chamberTempC: 50,
    }),
    TPU: createDefaultProfile("visionminer-22-idex", "TPU", {
      nozzleTempC: 225, bedTempC: 50, printSpeedMmS: 25,
      fanSpeedPercent: 40, retractionDistanceMm: 1, retractionSpeedMmS: 25,
      chamberTempC: 0,
    }),
    Nylon: createDefaultProfile("visionminer-22-idex", "Nylon", {
      nozzleTempC: 265, bedTempC: 80, printSpeedMmS: 40,
      fanSpeedPercent: 10, retractionDistanceMm: 0.8, retractionSpeedMmS: 30,
      chamberTempC: 50,
    }),
  },
  "makergear-ultra-one": {
    PLA: createDefaultProfile("makergear-ultra-one", "PLA", {
      nozzleTempC: 205,
      bedTempC: 60,
      printSpeedMmS: 60,
      fanSpeedPercent: 100,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
    }),
    PETG: createDefaultProfile("makergear-ultra-one", "PETG", {
      nozzleTempC: 235,
      bedTempC: 80,
      printSpeedMmS: 45,
      fanSpeedPercent: 40,
      retractionDistanceMm: 0.8,
      retractionSpeedMmS: 30,
    }),
    ABS: createDefaultProfile("makergear-ultra-one", "ABS", {
      nozzleTempC: 245,
      bedTempC: 100,
      printSpeedMmS: 45,
      fanSpeedPercent: 10,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
    }),
    ASA: createDefaultProfile("makergear-ultra-one", "ASA", {
      nozzleTempC: 250,
      bedTempC: 100,
      printSpeedMmS: 45,
      fanSpeedPercent: 10,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
    }),
    TPU: createDefaultProfile("makergear-ultra-one", "TPU", {
      nozzleTempC: 225,
      bedTempC: 50,
      printSpeedMmS: 25,
      fanSpeedPercent: 30,
      retractionDistanceMm: 3.0,
      retractionSpeedMmS: 20,
    }),
    Nylon: createDefaultProfile("makergear-ultra-one", "Nylon", {
      nozzleTempC: 255,
      bedTempC: 80,
      printSpeedMmS: 40,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.8,
      retractionSpeedMmS: 30,
    }),
  },
  "bambu-p1s": {
    PLA: createDefaultProfile("bambu-p1s", "PLA", {
      nozzleTempC: 220,
      bedTempC: 55,
      printSpeedMmS: 250,
      fanSpeedPercent: 100,
      retractionDistanceMm: 0.4,
      retractionSpeedMmS: 40,
    }),
    PETG: createDefaultProfile("bambu-p1s", "PETG", {
      nozzleTempC: 260,
      bedTempC: 70,
      printSpeedMmS: 150,
      fanSpeedPercent: 30,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 35,
    }),
    ABS: createDefaultProfile("bambu-p1s", "ABS", {
      nozzleTempC: 260,
      bedTempC: 90,
      printSpeedMmS: 150,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.4,
      retractionSpeedMmS: 40,
    }),
    ASA: createDefaultProfile("bambu-p1s", "ASA", {
      nozzleTempC: 260,
      bedTempC: 90,
      printSpeedMmS: 150,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.4,
      retractionSpeedMmS: 40,
    }),
    TPU: createDefaultProfile("bambu-p1s", "TPU", {
      nozzleTempC: 230,
      bedTempC: 35,
      printSpeedMmS: 50,
      fanSpeedPercent: 40,
      retractionDistanceMm: 1.0,
      retractionSpeedMmS: 25,
    }),
    Nylon: createDefaultProfile("bambu-p1s", "Nylon", {
      nozzleTempC: 270,
      bedTempC: 70,
      printSpeedMmS: 100,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 35,
    }),
  },
  "prusa-core-one": {
    PLA: createDefaultProfile("prusa-core-one", "PLA", {
      nozzleTempC: 210,
      bedTempC: 60,
      printSpeedMmS: 200,
      fanSpeedPercent: 100,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 40,
      chamberTempC: 0,
    }),
    PETG: createDefaultProfile("prusa-core-one", "PETG", {
      nozzleTempC: 240,
      bedTempC: 80,
      printSpeedMmS: 150,
      fanSpeedPercent: 40,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
      chamberTempC: 0,
    }),
    ABS: createDefaultProfile("prusa-core-one", "ABS", {
      nozzleTempC: 255,
      bedTempC: 100,
      printSpeedMmS: 150,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 40,
      chamberTempC: 45,
    }),
    ASA: createDefaultProfile("prusa-core-one", "ASA", {
      nozzleTempC: 260,
      bedTempC: 100,
      printSpeedMmS: 150,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 40,
      chamberTempC: 45,
    }),
    TPU: createDefaultProfile("prusa-core-one", "TPU", {
      nozzleTempC: 230,
      bedTempC: 50,
      printSpeedMmS: 45,
      fanSpeedPercent: 30,
      retractionDistanceMm: 1.5,
      retractionSpeedMmS: 25,
      chamberTempC: 0,
    }),
    Nylon: createDefaultProfile("prusa-core-one", "Nylon", {
      nozzleTempC: 270,
      bedTempC: 80,
      printSpeedMmS: 100,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
      chamberTempC: 45,
    }),
  },
  "prusa-mk4s": {
    PLA: createDefaultProfile("prusa-mk4s", "PLA", {
      nozzleTempC: 210,
      bedTempC: 60,
      printSpeedMmS: 200,
      fanSpeedPercent: 100,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 40,
    }),
    PETG: createDefaultProfile("prusa-mk4s", "PETG", {
      nozzleTempC: 240,
      bedTempC: 80,
      printSpeedMmS: 150,
      fanSpeedPercent: 40,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
    }),
    ABS: createDefaultProfile("prusa-mk4s", "ABS", {
      nozzleTempC: 255,
      bedTempC: 100,
      printSpeedMmS: 120,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 40,
    }),
    ASA: createDefaultProfile("prusa-mk4s", "ASA", {
      nozzleTempC: 260,
      bedTempC: 100,
      printSpeedMmS: 120,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.5,
      retractionSpeedMmS: 40,
    }),
    TPU: createDefaultProfile("prusa-mk4s", "TPU", {
      nozzleTempC: 230,
      bedTempC: 50,
      printSpeedMmS: 40,
      fanSpeedPercent: 30,
      retractionDistanceMm: 1.5,
      retractionSpeedMmS: 25,
    }),
    Nylon: createDefaultProfile("prusa-mk4s", "Nylon", {
      nozzleTempC: 270,
      bedTempC: 80,
      printSpeedMmS: 80,
      fanSpeedPercent: 20,
      retractionDistanceMm: 0.6,
      retractionSpeedMmS: 35,
    }),
  },
  "creality-ender-3": {
    PLA: createDefaultProfile("creality-ender-3", "PLA", {
      nozzleTempC: 200,
      bedTempC: 55,
      printSpeedMmS: 50,
      fanSpeedPercent: 100,
      retractionDistanceMm: 5.0,
      retractionSpeedMmS: 45,
    }),
    PETG: createDefaultProfile("creality-ender-3", "PETG", {
      nozzleTempC: 230,
      bedTempC: 75,
      printSpeedMmS: 40,
      fanSpeedPercent: 30,
      retractionDistanceMm: 5.5,
      retractionSpeedMmS: 40,
    }),
    ABS: createDefaultProfile("creality-ender-3", "ABS", {
      nozzleTempC: 240,
      bedTempC: 100,
      printSpeedMmS: 40,
      fanSpeedPercent: 10,
      retractionDistanceMm: 5.0,
      retractionSpeedMmS: 45,
    }),
    ASA: createDefaultProfile("creality-ender-3", "ASA", {
      nozzleTempC: 245,
      bedTempC: 100,
      printSpeedMmS: 40,
      fanSpeedPercent: 10,
      retractionDistanceMm: 5.0,
      retractionSpeedMmS: 45,
    }),
    TPU: createDefaultProfile("creality-ender-3", "TPU", {
      nozzleTempC: 220,
      bedTempC: 45,
      printSpeedMmS: 20,
      fanSpeedPercent: 20,
      retractionDistanceMm: 2.0,
      retractionSpeedMmS: 20,
    }),
    Nylon: createDefaultProfile("creality-ender-3", "Nylon", {
      nozzleTempC: 250,
      bedTempC: 70,
      printSpeedMmS: 30,
      fanSpeedPercent: 10,
      retractionDistanceMm: 5.5,
      retractionSpeedMmS: 40,
    }),
  },
  "creality-ender-5": {
    PLA: createDefaultProfile("creality-ender-5", "PLA", {
      nozzleTempC: 200,
      bedTempC: 55,
      printSpeedMmS: 50,
      fanSpeedPercent: 100,
      retractionDistanceMm: 5.0,
      retractionSpeedMmS: 45,
    }),
    PETG: createDefaultProfile("creality-ender-5", "PETG", {
      nozzleTempC: 230,
      bedTempC: 75,
      printSpeedMmS: 40,
      fanSpeedPercent: 30,
      retractionDistanceMm: 5.5,
      retractionSpeedMmS: 40,
    }),
    ABS: createDefaultProfile("creality-ender-5", "ABS", {
      nozzleTempC: 240,
      bedTempC: 100,
      printSpeedMmS: 40,
      fanSpeedPercent: 10,
      retractionDistanceMm: 5.0,
      retractionSpeedMmS: 45,
    }),
    ASA: createDefaultProfile("creality-ender-5", "ASA", {
      nozzleTempC: 245,
      bedTempC: 100,
      printSpeedMmS: 40,
      fanSpeedPercent: 10,
      retractionDistanceMm: 5.0,
      retractionSpeedMmS: 45,
    }),
    TPU: createDefaultProfile("creality-ender-5", "TPU", {
      nozzleTempC: 220,
      bedTempC: 45,
      printSpeedMmS: 20,
      fanSpeedPercent: 20,
      retractionDistanceMm: 2.0,
      retractionSpeedMmS: 20,
    }),
    Nylon: createDefaultProfile("creality-ender-5", "Nylon", {
      nozzleTempC: 250,
      bedTempC: 70,
      printSpeedMmS: 30,
      fanSpeedPercent: 10,
      retractionDistanceMm: 5.5,
      retractionSpeedMmS: 40,
    }),
  },
};

/** Printers without a curated table (user-created ones) inherit this baseline. */
const FALLBACK_PRINTER_ID = "creality-ender-3";

export function getDefaultProfile(
  printerId: PrinterId,
  filamentType: FilamentType,
  customFilaments: CustomFilament[] = [],
): FilamentProfile {
  const table = DEFAULT_PROFILES[printerId] ?? DEFAULT_PROFILES[FALLBACK_PRINTER_ID]!;
  if (isBuiltInFilament(filamentType)) {
    const profile = structuredClone(table[filamentType]);
    profile.printerId = printerId;
    return profile;
  }
  const custom = customFilaments.find((f) => f.name === filamentType);
  const base = structuredClone(table.PLA);
  if (!custom) {
    base.printerId = printerId;
    base.filamentType = filamentType;
    return base;
  }
  // Chamber field follows whether this printer's built-in profiles use one.
  const chamberApplicable = base.chamberTempC.applicable;
  const { chamberTempC, ...rest } = custom.values;
  return createDefaultProfile(printerId, filamentType, {
    ...rest,
    ...(chamberApplicable ? { chamberTempC: chamberTempC ?? 0 } : {}),
  });
}

export function getAllDefaultProfiles(
  printerId: PrinterId,
  customFilaments: CustomFilament[] = [],
): Record<FilamentType, FilamentProfile> {
  const names = [...FILAMENT_TYPES, ...customFilaments.map((f) => f.name)];
  const entries = names.map((type) => [type, getDefaultProfile(printerId, type, customFilaments)] as const);
  return Object.fromEntries(entries) as Record<FilamentType, FilamentProfile>;
}

export function cloneProfile(profile: FilamentProfile): FilamentProfile {
  return structuredClone(profile);
}

export function isModified(profile: FilamentProfile): boolean {
  return (
    profile.nozzleTempC.current !== profile.nozzleTempC.default ||
    profile.bedTempC.current !== profile.bedTempC.default ||
    profile.printSpeedMmS.current !== profile.printSpeedMmS.default ||
    profile.fanSpeedPercent.current !== profile.fanSpeedPercent.default ||
    profile.retractionDistanceMm.current !== profile.retractionDistanceMm.default ||
    profile.retractionSpeedMmS.current !== profile.retractionSpeedMmS.default ||
    (profile.chamberTempC.applicable && profile.chamberTempC.current !== profile.chamberTempC.default) ||
    profile.notes.trim().length > 0 ||
    (profile.manufacturer ?? "").trim().length > 0
  );
}

export function resetProfileToDefaults(profile: FilamentProfile): FilamentProfile {
  const reset = cloneProfile(profile);
  reset.nozzleTempC.current = reset.nozzleTempC.default;
  reset.bedTempC.current = reset.bedTempC.default;
  reset.printSpeedMmS.current = reset.printSpeedMmS.default;
  reset.fanSpeedPercent.current = reset.fanSpeedPercent.default;
  reset.retractionDistanceMm.current = reset.retractionDistanceMm.default;
  reset.retractionSpeedMmS.current = reset.retractionSpeedMmS.default;
  reset.chamberTempC.current = reset.chamberTempC.default;
  reset.notes = "";
  reset.manufacturer = "";
  delete reset.updatedAt;
  return reset;
}
