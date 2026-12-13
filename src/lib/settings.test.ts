// @ts-ignore -- bun provides this module at test time
import { afterEach, describe, expect, test } from "bun:test";
import { createDefaultSettings, getProfile, loadSettings, saveSettings } from "./settings";
import { RESERVED_CUSTOM_FILAMENT_NAMES } from "./filaments";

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
