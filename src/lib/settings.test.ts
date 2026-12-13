// @ts-ignore -- bun provides this module at test time
import { afterEach, describe, expect, test } from "bun:test";
import { createDefaultSettings, getProfile, loadSettings, saveSettings, syncFilamentProfile } from "./settings";
import { getDefaultProfile, RESERVED_CUSTOM_FILAMENT_NAMES } from "./filaments";
import { remoteProfilesWithoutConcurrentEdits } from "./filament-sync-state";

const globals = globalThis as unknown as Record<string, unknown>;
const originalWindow = globals["window"];
const originalStorage = globals["localStorage"];

function stubStorage(setItem: (key: string, value: string) => void) {
  globals["window"] = {};
  globals["localStorage"] = { setItem };
}

function stubSavedSettings(raw: string) {
  globals["window"] = {};
  globals["localStorage"] = { getItem: () => raw };
}

afterEach(() => {
  globals["window"] = originalWindow;
  globals["localStorage"] = originalStorage;
});

describe("loadSettings", () => {
  test("drops reserved and malformed custom filaments from corrupted saved data", () => {
    const validValues = {
      nozzleTempC: 240,
      bedTempC: 80,
      printSpeedMmS: 50,
      fanSpeedPercent: 30,
      retractionDistanceMm: 1,
      retractionSpeedMmS: 30,
    };
    const saved = {
      selectedFilamentType: "__proto__",
      customFilaments: [
        { name: "PC Blend", needsEnclosure: true, values: validValues },
        ...RESERVED_CUSTOM_FILAMENT_NAMES.map((name) => ({
          name,
          needsEnclosure: false,
          values: validValues,
        })),
        null,
        { name: 42, needsEnclosure: false, values: validValues },
        { name: "Missing values", needsEnclosure: false },
        {
          name: "Bad number",
          needsEnclosure: false,
          values: { ...validValues, nozzleTempC: "hot" },
        },
      ],
    };
    stubSavedSettings(JSON.stringify(saved));

    const loaded = loadSettings();
    expect(loaded.customFilaments.map((filament) => filament.name)).toEqual(["PC Blend"]);
    expect(loaded.selectedFilamentType).toBe("PLA");
    expect(getProfile(loaded, "makergear-ultra-one", "__proto__").filamentType).toBe("__proto__");
    expect(getProfile(loaded, "makergear-ultra-one", "PC Blend").nozzleTempC.current).toBe(240);
  });
});

describe("syncFilamentProfile", () => {
  test("spool mode copies only spool values and preserves target defaults and motion settings", () => {
    const source = {
      ...getDefaultProfile("makergear-ultra-one", "PLA"),
      manufacturer: "Polymaker",
      notes: "Keep the door open",
    };
    source.nozzleTempC.current = 225;
    source.bedTempC.current = 65;
    source.fanSpeedPercent.current = 80;
    source.printSpeedMmS.current = 120;
    source.retractionDistanceMm.current = 2;
    source.retractionSpeedMmS.current = 45;
    const target = getDefaultProfile("bambu-p1s", "PLA");
    target.printSpeedMmS.current = 75;
    target.retractionDistanceMm.current = 1.2;
    target.retractionSpeedMmS.current = 28;

    const result = syncFilamentProfile(source, target, "spool");

    expect(result.nozzleTempC).toEqual({ default: target.nozzleTempC.default, current: 225 });
    expect(result.bedTempC.current).toBe(65);
    expect(result.fanSpeedPercent.current).toBe(80);
    expect(result.manufacturer).toBe("Polymaker");
    expect(result.notes).toBe("Keep the door open");
    expect(result.printSpeedMmS.current).toBe(75);
    expect(result.retractionDistanceMm.current).toBe(1.2);
    expect(result.retractionSpeedMmS.current).toBe(28);
  });

  test("all-settings mode also copies speed and retraction without replacing defaults", () => {
    const source = getDefaultProfile("makergear-ultra-one", "PETG");
    source.printSpeedMmS.current = 90;
    source.retractionDistanceMm.current = 1.5;
    source.retractionSpeedMmS.current = 40;
    const target = getDefaultProfile("bambu-p1s", "PETG");

    const result = syncFilamentProfile(source, target, "all");

    expect(result.printSpeedMmS).toEqual({ default: target.printSpeedMmS.default, current: 90 });
    expect(result.retractionDistanceMm.current).toBe(1.5);
    expect(result.retractionSpeedMmS.current).toBe(40);
  });

  test("chamber temperature copies only when source and target both support it", () => {
    const source = getDefaultProfile("visionminer-22-idex", "ABS");
    source.chamberTempC.current = 55;
    const supportedTarget = getDefaultProfile("prusa-core-one", "ABS");
    const unsupportedTarget = getDefaultProfile("makergear-ultra-one", "ABS");

    expect(syncFilamentProfile(source, supportedTarget, "all").chamberTempC).toEqual({
      default: supportedTarget.chamberTempC.default,
      current: 55,
      applicable: true,
    });
    expect(syncFilamentProfile(source, unsupportedTarget, "all").chamberTempC).toEqual(
      unsupportedTarget.chamberTempC,
    );
  });
});

test("account downloads preserve only profiles edited while the download was in flight", () => {
  const original = getDefaultProfile("makergear-ultra-one", "PLA");
  const atStart = { "makergear-ultra-one": { PLA: original } };
  const current = structuredClone(atStart);
  current["makergear-ultra-one"]!.PLA.nozzleTempC.current = 230;
  const remote = {
    "makergear-ultra-one": {
      PLA: { ...original, nozzleTempC: { ...original.nozzleTempC, current: 250 } },
      PETG: getDefaultProfile("makergear-ultra-one", "PETG"),
    },
  };

  const result = remoteProfilesWithoutConcurrentEdits(remote, atStart, current);

  expect(result["makergear-ultra-one"]?.["PLA"]).toBeUndefined();
  expect(result["makergear-ultra-one"]?.["PETG"]).toEqual(remote["makergear-ultra-one"]["PETG"]);
});

describe("saveSettings", () => {
  test("reports success and writes the settings when storage works", () => {
    const written: [string, string][] = [];
    stubStorage((key, value) => written.push([key, value]));

    expect(saveSettings(createDefaultSettings())).toBe(true);
    expect(written).toHaveLength(1);
    expect(JSON.parse(written[0]![1]).selectedFilamentType).toBe("PLA");
  });

  test("reports failure instead of throwing when the write is refused", () => {
    stubStorage(() => {
      throw new Error("storage blocked");
    });

    expect(saveSettings(createDefaultSettings())).toBe(false);
  });
});
