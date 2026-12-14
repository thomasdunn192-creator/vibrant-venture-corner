import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createCustomPrinter,
  resolvePrinters,
  STOCK_PRINTERS,
  type Printer,
  type PrinterId,
  type PrinterOverride,
} from "./printers";
import {
  FILAMENT_TYPES,
  MAX_CUSTOM_FILAMENTS,
  type CustomFilament,
  type FilamentProfile,
  type FilamentType,
  getAllDefaultProfiles,
  getDefaultProfile,
  isReservedCustomFilamentName,
} from "./filaments";
import {
  mergeFilamentState,
  type FilamentDeletions,
  type FilamentSyncState,
} from "./filament-sync-state";

const STORAGE_KEY = "printops-v1";

export interface AppSettings {
  selectedPrinterId: PrinterId;
  selectedFilamentType: FilamentType;
  profiles: Record<PrinterId, Record<FilamentType, FilamentProfile>>;
  setupProgress: Record<PrinterId, boolean[]>;
  /** User edits applied on top of stock or custom printer specs. */
  printerOverrides: Record<PrinterId, PrinterOverride>;
  /** Printers the user created. */
  customPrinters: Printer[];
  /** Filaments the user created; available on every printer. */
  customFilaments: CustomFilament[];
  /** Recently deleted custom filaments, so a stale device can't bring them back. */
  deletedCustomFilaments: FilamentDeletions;
}

const STEP_COUNTS: Record<string, number> = {
  "makergear-ultra-one": 10,
};
const DEFAULT_STEP_COUNT = 7;

function stepCountFor(printerId: PrinterId): number {
  return STEP_COUNTS[printerId] ?? DEFAULT_STEP_COUNT;
}

export function createDefaultSettings(): AppSettings {
  const profiles: AppSettings["profiles"] = {};
  const setupProgress: AppSettings["setupProgress"] = {};
  for (const printer of STOCK_PRINTERS) {
    profiles[printer.id] = getAllDefaultProfiles(printer.id);
    setupProgress[printer.id] = Array(stepCountFor(printer.id)).fill(false);
  }
  return {
    selectedPrinterId: "makergear-ultra-one",
    selectedFilamentType: "PLA",
    profiles,
    setupProgress,
    printerOverrides: {},
    customPrinters: [],
    customFilaments: [],
    deletedCustomFilaments: {},
  };
}

function normalizeDeletions(raw: unknown): FilamentDeletions {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: FilamentDeletions = {};
  for (const [name, at] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof at === "number" && Number.isFinite(at)) out[name.toLowerCase()] = at;
  }
  return out;
}

const stampAll = (table: Record<FilamentType, FilamentProfile>, now: number) =>
  Object.fromEntries(
    Object.entries(table).map(([type, profile]) => [type, { ...profile, updatedAt: now }]),
  ) as Record<FilamentType, FilamentProfile>;

const REQUIRED_CUSTOM_FILAMENT_VALUES = [
  "nozzleTempC",
  "bedTempC",
  "printSpeedMmS",
  "fanSpeedPercent",
  "retractionDistanceMm",
  "retractionSpeedMmS",
] as const;

/** Rejects malformed or unsafe saved data before it can reach profile lookups. */
function isValidCustomFilament(raw: unknown): raw is CustomFilament {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Partial<CustomFilament>;
  if (
    typeof candidate.name !== "string" ||
    candidate.name.trim().length === 0 ||
    isReservedCustomFilamentName(candidate.name) ||
    typeof candidate.needsEnclosure !== "boolean" ||
    !candidate.values ||
    typeof candidate.values !== "object"
  ) {
    return false;
  }
  const values = candidate.values as unknown as Record<string, unknown>;
  const isFiniteNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);
  return (
    REQUIRED_CUSTOM_FILAMENT_VALUES.every((key) => isFiniteNumber(values[key])) &&
    (values["chamberTempC"] === undefined || isFiniteNumber(values["chamberTempC"]))
  );
}

/** Accepts the shared list, or a per-machine map from an older save (merged by name). */
function normalizeCustomFilaments(raw: unknown): CustomFilament[] {
  if (!raw || typeof raw !== "object") return [];
  const lists = Array.isArray(raw)
    ? [raw]
    : Object.values(raw as Record<string, unknown>).filter(Array.isArray);
  const seen = new Set<string>();
  const out: CustomFilament[] = [];
  for (const list of lists) {
    for (const candidate of list) {
      if (!isValidCustomFilament(candidate)) continue;
      const key = candidate.name.toLowerCase();
      if (!seen.has(key) && out.length < MAX_CUSTOM_FILAMENTS) {
        seen.add(key);
        out.push(candidate);
      }
    }
  }
  return out;
}

/** Makes sure every known printer has a profile table and a progress array. */
function ensurePrinterData(settings: AppSettings): AppSettings {
  const ids = new Set<PrinterId>([
    ...STOCK_PRINTERS.map((p) => p.id),
    ...settings.customPrinters.map((p) => p.id),
    settings.selectedPrinterId,
  ]);
  let changed = false;
  const profiles = { ...settings.profiles };
  const setupProgress = { ...settings.setupProgress };
  for (const id of ids) {
    if (!Object.hasOwn(profiles, id) || !profiles[id]) {
      profiles[id] = getAllDefaultProfiles(id, settings.customFilaments);
      changed = true;
    } else {
      for (const f of settings.customFilaments) {
        if (!Object.hasOwn(profiles[id]!, f.name) || !profiles[id]![f.name]) {
          profiles[id] = {
            ...profiles[id]!,
            [f.name]: getDefaultProfile(id, f.name, settings.customFilaments),
          };
          changed = true;
        }
      }
    }
    if (!setupProgress[id] || setupProgress[id]!.length !== stepCountFor(id)) {
      setupProgress[id] = Array(stepCountFor(id)).fill(false);
      changed = true;
    }
  }
  const knownFilaments = [...FILAMENT_TYPES, ...settings.customFilaments.map((f) => f.name)] as string[];
  const selectedFilamentType = knownFilaments.includes(settings.selectedFilamentType)
    ? settings.selectedFilamentType
    : "PLA";
  if (selectedFilamentType !== settings.selectedFilamentType) changed = true;
  return changed ? { ...settings, profiles, setupProgress, selectedFilamentType } : settings;
}

export function loadSettings(): AppSettings {
  if (typeof window === "undefined") return createDefaultSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const defaults = createDefaultSettings();
    return ensurePrinterData({
      ...defaults,
      ...parsed,
      profiles: { ...defaults.profiles, ...(parsed.profiles ?? {}) },
      setupProgress: { ...defaults.setupProgress, ...(parsed.setupProgress ?? {}) },
      printerOverrides: parsed.printerOverrides ?? {},
      customPrinters: parsed.customPrinters ?? [],
      customFilaments: normalizeCustomFilaments(parsed.customFilaments),
      deletedCustomFilaments: normalizeDeletions(parsed.deletedCustomFilaments),
    });
  } catch {
    return createDefaultSettings();
  }
}

/** Returns false when the browser refused the write (storage blocked or full). */
export function saveSettings(settings: AppSettings): boolean {
  if (typeof window === "undefined") return true;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

/** Safe profile lookup: never returns undefined, even for a brand-new printer. */
export function getProfile(
  settings: AppSettings,
  printerId: PrinterId,
  filamentType: FilamentType,
): FilamentProfile {
  const printerProfiles = Object.hasOwn(settings.profiles, printerId)
    ? settings.profiles[printerId]
    : undefined;
  const profile =
    printerProfiles && Object.hasOwn(printerProfiles, filamentType)
      ? printerProfiles[filamentType]
      : undefined;
  return profile ?? getDefaultProfile(printerId, filamentType, settings.customFilaments);
}

export function getSetupProgress(settings: AppSettings, printerId: PrinterId): boolean[] {
  return settings.setupProgress[printerId] ?? Array(stepCountFor(printerId)).fill(false);
}

export type FilamentSyncMode = "spool" | "all";

/** Copies current values only; every target keeps its own machine-specific defaults. */
export function syncFilamentProfile(
  source: FilamentProfile,
  target: FilamentProfile,
  mode: FilamentSyncMode,
): FilamentProfile {
  const synced: FilamentProfile = {
    ...target,
    nozzleTempC: { ...target.nozzleTempC, current: source.nozzleTempC.current },
    bedTempC: { ...target.bedTempC, current: source.bedTempC.current },
    fanSpeedPercent: { ...target.fanSpeedPercent, current: source.fanSpeedPercent.current },
    manufacturer: source.manufacturer ?? "",
    notes: source.notes,
  };
  if (mode === "all") {
    synced.printSpeedMmS = { ...target.printSpeedMmS, current: source.printSpeedMmS.current };
    synced.retractionDistanceMm = {
      ...target.retractionDistanceMm,
      current: source.retractionDistanceMm.current,
    };
    synced.retractionSpeedMmS = {
      ...target.retractionSpeedMmS,
      current: source.retractionSpeedMmS.current,
    };
  }
  if (source.chamberTempC.applicable && target.chamberTempC.applicable) {
    synced.chamberTempC = { ...target.chamberTempC, current: source.chamberTempC.current };
  }
  return synced;
}

export function useAppSettings() {
  const [settings, setSettingsState] = useState<AppSettings>(createDefaultSettings);
  const [hydrated, setHydrated] = useState(false);
  /** True when the most recent write to this device's storage failed. */
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    setSettingsState(loadSettings());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) setSaveError(!saveSettings(settings));
  }, [settings, hydrated]);

  const printers = useMemo(
    () => resolvePrinters(settings.printerOverrides, settings.customPrinters),
    [settings.printerOverrides, settings.customPrinters],
  );

  const setSettings = useCallback((updater: (prev: AppSettings) => AppSettings) => {
    setSettingsState((prev) => ensurePrinterData(updater(prev)));
  }, []);

  const setSelectedPrinterId = useCallback((id: PrinterId) => {
    setSettingsState((prev) => ensurePrinterData({ ...prev, selectedPrinterId: id }));
  }, []);

  const setSelectedFilamentType = useCallback((type: FilamentType) => {
    setSettingsState((prev) => ({ ...prev, selectedFilamentType: type }));
  }, []);

  const updateProfile = useCallback(
    (printerId: PrinterId, type: FilamentType, patch: Partial<FilamentProfile>) => {
      setSettingsState((prev) => {
        const base = Object.hasOwn(prev.profiles, printerId)
          ? prev.profiles[printerId]!
          : getAllDefaultProfiles(printerId, prev.customFilaments);
        const current = Object.hasOwn(base, type)
          ? base[type]!
          : getDefaultProfile(printerId, type, prev.customFilaments);
        return {
          ...prev,
          profiles: {
            ...prev.profiles,
            [printerId]: { ...base, [type]: { ...current, ...patch, updatedAt: Date.now() } },
          },
        };
      });
    },
    [],
  );

  const resetProfile = useCallback((printerId: PrinterId, type: FilamentType) => {
    setSettingsState((prev) => {
      const base = Object.hasOwn(prev.profiles, printerId)
        ? prev.profiles[printerId]!
        : getAllDefaultProfiles(printerId, prev.customFilaments);
      return {
        ...prev,
        profiles: {
          ...prev.profiles,
          [printerId]: {
            ...base,
            [type]: { ...getDefaultProfile(printerId, type, prev.customFilaments), updatedAt: Date.now() },
          },
        },
      };
    });
  }, []);

  const resetAllProfilesForPrinter = useCallback((printerId: PrinterId) => {
    setSettingsState((prev) => ({
      ...prev,
      profiles: {
        ...prev.profiles,
        [printerId]: stampAll(getAllDefaultProfiles(printerId, prev.customFilaments), Date.now()),
      },
    }));
  }, []);

  const toggleSetupStep = useCallback((printerId: PrinterId, stepIndex: number) => {
    setSettingsState((prev) => {
      const progress = [...(prev.setupProgress[printerId] ?? Array(stepCountFor(printerId)).fill(false))];
      progress[stepIndex] = !progress[stepIndex];
      return { ...prev, setupProgress: { ...prev.setupProgress, [printerId]: progress } };
    });
  }, []);

  const updatePrinter = useCallback((printerId: PrinterId, patch: PrinterOverride) => {
    setSettingsState((prev) => ({
      ...prev,
      printerOverrides: {
        ...prev.printerOverrides,
        [printerId]: { ...(prev.printerOverrides[printerId] ?? {}), ...patch },
      },
    }));
  }, []);

  const resetPrinter = useCallback((printerId: PrinterId) => {
    setSettingsState((prev) => {
      const next = { ...prev.printerOverrides };
      delete next[printerId];
      return { ...prev, printerOverrides: next };
    });
  }, []);

  const addCustomPrinter = useCallback((name: string): Printer => {
    const printer = createCustomPrinter(name);
    setSettingsState((prev) =>
      ensurePrinterData({ ...prev, customPrinters: [...prev.customPrinters, printer] }),
    );
    return printer;
  }, []);

  const deleteCustomPrinter = useCallback((printerId: PrinterId) => {
    setSettingsState((prev) => {
      const customPrinters = prev.customPrinters.filter((p) => p.id !== printerId);
      const overrides = { ...prev.printerOverrides };
      delete overrides[printerId];
      const profiles = { ...prev.profiles };
      delete profiles[printerId];
      const setupProgress = { ...prev.setupProgress };
      delete setupProgress[printerId];
      const selectedPrinterId =
        prev.selectedPrinterId === printerId ? STOCK_PRINTERS[0]!.id : prev.selectedPrinterId;
      return ensurePrinterData({
        ...prev,
        customPrinters,
        printerOverrides: overrides,
        profiles,
        setupProgress,
        selectedPrinterId,
      });
    });
  }, []);

  /** Returns false when the cap is reached or the name is taken. */
  const addCustomFilament = useCallback((filament: CustomFilament): boolean => {
    let ok = false;
    setSettingsState((prev) => {
      const taken = [...FILAMENT_TYPES, ...prev.customFilaments.map((f) => f.name)].some(
        (n) => n.toLowerCase() === filament.name.toLowerCase(),
      );
      if (taken || prev.customFilaments.length >= MAX_CUSTOM_FILAMENTS) return prev;
      ok = true;
      const deletedCustomFilaments = { ...prev.deletedCustomFilaments };
      delete deletedCustomFilaments[filament.name.toLowerCase()];
      return ensurePrinterData({
        ...prev,
        deletedCustomFilaments,
        customFilaments: [...prev.customFilaments, { ...filament, updatedAt: Date.now() }],
        selectedFilamentType: filament.name,
      });
    });
    return ok;
  }, []);

  const deleteCustomFilament = useCallback((name: string) => {
    setSettingsState((prev) => {
      if (!prev.customFilaments.some((f) => f.name === name)) return prev;
      const profiles: AppSettings["profiles"] = {};
      for (const [id, table] of Object.entries(prev.profiles)) {
        const next = { ...table };
        delete next[name];
        profiles[id] = next;
      }
      return ensurePrinterData({
        ...prev,
        customFilaments: prev.customFilaments.filter((f) => f.name !== name),
        deletedCustomFilaments: { ...prev.deletedCustomFilaments, [name.toLowerCase()]: Date.now() },
        profiles,
        selectedFilamentType: prev.selectedFilamentType === name ? "PLA" : prev.selectedFilamentType,
      });
    });
  }, []);

  const syncProfileToAllPrinters = useCallback(
    (sourcePrinterId: PrinterId, filamentType: FilamentType, mode: FilamentSyncMode) => {
      setSettingsState((prev) => {
        const source = getProfile(prev, sourcePrinterId, filamentType);
        const profiles: AppSettings["profiles"] = { ...prev.profiles };
        for (const printer of [...STOCK_PRINTERS, ...prev.customPrinters]) {
          if (printer.id === sourcePrinterId) continue;
          const base = Object.hasOwn(profiles, printer.id)
            ? profiles[printer.id]!
            : getAllDefaultProfiles(printer.id, prev.customFilaments);
          const target = Object.hasOwn(base, filamentType)
            ? base[filamentType]!
            : getDefaultProfile(printer.id, filamentType, prev.customFilaments);
          profiles[printer.id] = {
            ...base,
            [filamentType]: { ...syncFilamentProfile(source, target, mode), updatedAt: Date.now() },
          };
        }
        return ensurePrinterData({ ...prev, profiles });
      });
    },
    [],
  );

  /** Newest-wins merge of account filament state into this device's state. */
  const applyRemoteFilamentState = useCallback((remote: FilamentSyncState) => {
    setSettingsState((prev) => {
      const merged = mergeFilamentState(filamentStateOf(prev), remote);
      return ensurePrinterData({ ...prev, ...merged });
    });
  }, []);

  /** Applies printer edits pulled down from the user's account. */
  const applyRemotePrinterState = useCallback(
    (overrides: Record<PrinterId, PrinterOverride>, customPrinters: Printer[]) => {
      setSettingsState((prev) =>
        ensurePrinterData({
          ...prev,
          printerOverrides: { ...overrides, ...prev.printerOverrides },
          customPrinters: [
            ...customPrinters.filter((p) => !prev.customPrinters.some((c) => c.id === p.id)),
            ...prev.customPrinters,
          ],
        }),
      );
    },
    [],
  );

  return {
    settings,
    hydrated,
    saveError,
    printers,
    setSettings,
    setSelectedPrinterId,
    setSelectedFilamentType,
    updateProfile,
    resetProfile,
    resetAllProfilesForPrinter,
    toggleSetupStep,
    updatePrinter,
    resetPrinter,
    addCustomPrinter,
    deleteCustomPrinter,
    applyRemotePrinterState,
    applyRemoteFilamentState,
    syncProfileToAllPrinters,
    addCustomFilament,
    deleteCustomFilament,
  };
}

/** The parts of the settings that sync to an account as filament data. */
export function filamentStateOf(settings: AppSettings): FilamentSyncState {
  return {
    profiles: settings.profiles,
    customFilaments: settings.customFilaments,
    deletedCustomFilaments: settings.deletedCustomFilaments,
  };
}
