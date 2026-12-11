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
} from "./filaments";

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
  /** Filaments the user created, keyed by the one machine each belongs to. */
  customFilaments: Record<PrinterId, CustomFilament[]>;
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
    customFilaments: {},
  };
}

export function getCustomFilaments(settings: Pick<AppSettings, "customFilaments">, printerId: PrinterId): CustomFilament[] {
  return settings.customFilaments[printerId] ?? [];
}

/** Older saves stored one shared list; give each printer that already had the filament its own copy. */
function migrateCustomFilaments(raw: unknown, profiles: AppSettings["profiles"]): AppSettings["customFilaments"] {
  if (Array.isArray(raw)) {
    const out: AppSettings["customFilaments"] = {};
    for (const [id, table] of Object.entries(profiles)) {
      const list = (raw as CustomFilament[]).filter((f) => table[f.name]);
      if (list.length) out[id] = list;
    }
    return out;
  }
  return raw && typeof raw === "object" ? (raw as AppSettings["customFilaments"]) : {};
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
    if (!profiles[id]) {
      profiles[id] = getAllDefaultProfiles(id, getCustomFilaments(settings, id));
      changed = true;
    } else {
      const customs = getCustomFilaments(settings, id);
      for (const f of customs) {
        if (!profiles[id]![f.name]) {
          profiles[id] = {
            ...profiles[id]!,
            [f.name]: getDefaultProfile(id, f.name, customs),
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
  const knownFilaments = [...FILAMENT_TYPES, ...getCustomFilaments(settings, settings.selectedPrinterId).map((f) => f.name)] as string[];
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
      customFilaments: migrateCustomFilaments(parsed.customFilaments, {
        ...defaults.profiles,
        ...(parsed.profiles ?? {}),
      }),
    });
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

/** Safe profile lookup: never returns undefined, even for a brand-new printer. */
export function getProfile(
  settings: AppSettings,
  printerId: PrinterId,
  filamentType: FilamentType,
): FilamentProfile {
  return (
    settings.profiles[printerId]?.[filamentType] ??
    getDefaultProfile(printerId, filamentType, getCustomFilaments(settings, printerId))
  );
}

export function getSetupProgress(settings: AppSettings, printerId: PrinterId): boolean[] {
  return settings.setupProgress[printerId] ?? Array(stepCountFor(printerId)).fill(false);
}

export function useAppSettings() {
  const [settings, setSettingsState] = useState<AppSettings>(createDefaultSettings);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSettingsState(loadSettings());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveSettings(settings);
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
    setSettingsState((prev) => ensurePrinterData({ ...prev, selectedFilamentType: type }));
  }, []);

  const updateProfile = useCallback(
    (printerId: PrinterId, type: FilamentType, patch: Partial<FilamentProfile>) => {
      setSettingsState((prev) => {
        const base = prev.profiles[printerId] ?? getAllDefaultProfiles(printerId, getCustomFilaments(prev, printerId));
        const current = base[type] ?? getDefaultProfile(printerId, type, getCustomFilaments(prev, printerId));
        return {
          ...prev,
          profiles: {
            ...prev.profiles,
            [printerId]: { ...base, [type]: { ...current, ...patch } },
          },
        };
      });
    },
    [],
  );

  const resetProfile = useCallback((printerId: PrinterId, type: FilamentType) => {
    setSettingsState((prev) => {
      const base = prev.profiles[printerId] ?? getAllDefaultProfiles(printerId, getCustomFilaments(prev, printerId));
      return {
        ...prev,
        profiles: {
          ...prev.profiles,
          [printerId]: { ...base, [type]: getDefaultProfile(printerId, type, getCustomFilaments(prev, printerId)) },
        },
      };
    });
  }, []);

  const resetAllProfilesForPrinter = useCallback((printerId: PrinterId) => {
    setSettingsState((prev) => ({
      ...prev,
      profiles: {
        ...prev.profiles,
        [printerId]: getAllDefaultProfiles(printerId, getCustomFilaments(prev, printerId)),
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
      const customFilaments = { ...prev.customFilaments };
      delete customFilaments[printerId];
      const selectedPrinterId =
        prev.selectedPrinterId === printerId ? STOCK_PRINTERS[0]!.id : prev.selectedPrinterId;
      return ensurePrinterData({
        ...prev,
        customPrinters,
        printerOverrides: overrides,
        profiles,
        setupProgress,
        selectedPrinterId,
        customFilaments,
      });
    });
  }, []);

  /** Adds a filament to one machine only; ignored if the name is taken there or the cap is reached. */
  const addCustomFilament = useCallback((printerId: PrinterId, filament: CustomFilament) => {
    setSettingsState((prev) => {
      const list = getCustomFilaments(prev, printerId);
      const taken = [...FILAMENT_TYPES, ...list.map((f) => f.name)].some(
        (n) => n.toLowerCase() === filament.name.toLowerCase(),
      );
      if (taken || list.length >= MAX_CUSTOM_FILAMENTS) return prev;
      return ensurePrinterData({
        ...prev,
        customFilaments: { ...prev.customFilaments, [printerId]: [...list, filament] },
        selectedPrinterId: printerId,
        selectedFilamentType: filament.name,
      });
    });
  }, []);

  const deleteCustomFilament = useCallback((printerId: PrinterId, name: string) => {
    setSettingsState((prev) => {
      const list = getCustomFilaments(prev, printerId);
      if (!list.some((f) => f.name === name)) return prev;
      const table = { ...(prev.profiles[printerId] ?? {}) };
      delete table[name];
      return ensurePrinterData({
        ...prev,
        customFilaments: { ...prev.customFilaments, [printerId]: list.filter((f) => f.name !== name) },
        profiles: { ...prev.profiles, [printerId]: table },
      });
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
    addCustomFilament,
    deleteCustomFilament,
  };
}
