// @ts-ignore -- bun provides this module at test time
import { describe, expect, test } from "bun:test";
import {
  analyticsFilamentLabel,
  filamentNeedsEnclosure,
  getDefaultProfile,
  isModified,
  RESERVED_CUSTOM_FILAMENT_NAMES,
  resetProfileToDefaults,
  validateCustomFilamentName,
} from "./filaments";

const pc = { name: "PC Blend", needsEnclosure: true, values: { nozzleTempC: 270, bedTempC: 110, printSpeedMmS: 60, fanSpeedPercent: 10, retractionDistanceMm: 1, retractionSpeedMmS: 30 } };

test("manufacturer belongs to an individual filament profile and resets with it", () => {
  const pla = getDefaultProfile("bambu-p1s", "PLA");
  pla.manufacturer = "Polymaker";
  expect(isModified(pla)).toBe(true);
  expect(getDefaultProfile("bambu-p1s", "PETG").manufacturer).toBe("");
  expect(getDefaultProfile("makergear-ultra-one", "PLA").manufacturer).toBe("");
  expect(resetProfileToDefaults(pla).manufacturer).toBe("");
  const { manufacturer, ...legacyProfile } = getDefaultProfile("bambu-p1s", "PLA");
  expect(isModified(legacyProfile)).toBe(false);
});

describe("custom filaments", () => {
  for (const reservedName of RESERVED_CUSTOM_FILAMENT_NAMES) {
    test(`reserved name ${reservedName} is rejected case-insensitively`, () => {
      expect(validateCustomFilamentName(reservedName, [])).toBe(
        "That name is reserved. Choose a different filament name.",
      );
      expect(validateCustomFilamentName(reservedName.toUpperCase(), [])).toBe(
        "That name is reserved. Choose a different filament name.",
      );
    });
  }
  test("names over 30 chars are rejected", () => {
    expect(validateCustomFilamentName("x".repeat(31), [])).not.toBeNull();
  });
  test("duplicate names are rejected case-insensitively", () => {
    expect(validateCustomFilamentName(" pla ", ["PLA"])).not.toBeNull();
  });
  test("line breaks are rejected", () => {
    expect(validateCustomFilamentName("a\nb", [])).not.toBeNull();
  });
  test("custom names go to analytics as Custom", () => {
    expect(analyticsFilamentLabel("PC Blend")).toBe("Custom");
    expect(analyticsFilamentLabel("PETG")).toBe("PETG");
  });
  test("enclosure flag: ABS built-in true, custom uses its checkbox", () => {
    expect(filamentNeedsEnclosure("ABS")).toBe(true);
    expect(filamentNeedsEnclosure("PLA")).toBe(false);
    expect(filamentNeedsEnclosure("PC Blend", [pc])).toBe(true);
  });
  test("custom defaults are the entered values on any printer", () => {
    expect(getDefaultProfile("bambu-p1s", "PC Blend", [pc]).nozzleTempC.default).toBe(270);
  });
});
