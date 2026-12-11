// @ts-ignore -- bun provides this module at test time
import { afterEach, describe, expect, test } from "bun:test";
import { createDefaultSettings, saveSettings } from "./settings";

const globals = globalThis as unknown as Record<string, unknown>;
const originalWindow = globals["window"];
const originalStorage = globals["localStorage"];

function stubStorage(setItem: (key: string, value: string) => void) {
  globals["window"] = {};
  globals["localStorage"] = { setItem };
}

afterEach(() => {
  globals["window"] = originalWindow;
  globals["localStorage"] = originalStorage;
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
