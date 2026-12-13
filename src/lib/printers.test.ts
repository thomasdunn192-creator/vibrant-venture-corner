// @ts-ignore -- bun provides this module at test time
import { expect, test } from "bun:test";
import { getStockPrinter, isStockPrinter, resolvePrinters, type Printer } from "./printers";
import { getFilamentCapabilityWarnings, getTempOverrideWarning } from "./compatibility";
import { FILAMENT_TYPES, getDefaultProfile } from "./filaments";
import { createDefaultSettings } from "./settings";

test("VisionMiner follows MakerGear and precedes Bambu in printer lists", () => {
  expect(resolvePrinters().slice(0, 3).map((printer) => printer.id)).toEqual([
    "makergear-ultra-one",
    "visionminer-22-idex",
    "bambu-p1s",
  ]);
});

test("VisionMiner 22 IDEX is a default printer with v3 hardware specifications", () => {
  expect(isStockPrinter("visionminer-22-idex")).toBe(true);
  expect(getStockPrinter("visionminer-22-idex")).toMatchObject({
    name: "VisionMiner 22 IDEX",
    buildVolume: "350 x 350 x 450 mm",
    nozzleDiameterDefault: 0.4,
    maxNozzleTemp: 500,
    maxBedTemp: 200,
    hasEnclosure: true,
    hasHeatedChamber: true,
    extruderType: "direct",
  });
  expect(resolvePrinters().some((p) => p.id === "visionminer-22-idex")).toBe(true);
});

test("VisionMiner has independent filament defaults and setup progress", () => {
  const settings = createDefaultSettings();
  expect(settings.setupProgress["visionminer-22-idex"]).toHaveLength(7);
  for (const type of FILAMENT_TYPES) {
    const profile = getDefaultProfile("visionminer-22-idex", type);
    expect(profile.printerId).toBe("visionminer-22-idex");
    expect(profile.chamberTempC.applicable).toBe(true);
    expect(settings.profiles["visionminer-22-idex"]?.[type]).toEqual(profile);
  }
  expect(getDefaultProfile("visionminer-22-idex", "PLA").chamberTempC.default).toBe(0);
  expect(getDefaultProfile("visionminer-22-idex", "ABS").chamberTempC.default).toBe(50);
});

test("filament warnings use edited printer temperature and enclosure limits", () => {
  const editedPrinter: Printer = {
    ...getStockPrinter("creality-ender-3")!,
    maxNozzleTemp: 220,
    hasEnclosure: true,
  };
  const printers = resolvePrinters().map((printer) =>
    printer.id === editedPrinter.id ? editedPrinter : printer,
  );
  const profile = getDefaultProfile("creality-ender-3", "ABS");

  const warnings = getFilamentCapabilityWarnings(
    editedPrinter.id,
    "ABS",
    profile,
    [],
    printers,
  );
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.message).toContain("rated 220°C maximum");
  expect(getTempOverrideWarning(editedPrinter.id, "nozzle", 230, printers)).toContain(
    "rated 220°C nozzle maximum",
  );
});