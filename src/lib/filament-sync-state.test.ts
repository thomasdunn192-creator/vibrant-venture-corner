// @ts-ignore -- bun provides this module at test time
import { describe, expect, test } from "bun:test";
import { getDefaultProfile, type CustomFilament } from "./filaments";
import {
  DELETION_MARKER_TTL_MS,
  hasDifferentLocalEdits,
  mergeFilamentState,
  prepareFilamentPush,
  type FilamentSyncState,
} from "./filament-sync-state";
import {
  filamentSettingsReadSchema,
  filamentSettingsWriteSchema,
} from "./filament-sync.functions";

const P = "makergear-ultra-one";
const NOW = 1_800_000_000_000;
const pc: CustomFilament = {
  name: "PC Blend",
  needsEnclosure: true,
  values: { nozzleTempC: 270, bedTempC: 110, printSpeedMmS: 60, fanSpeedPercent: 10, retractionDistanceMm: 1, retractionSpeedMmS: 30 },
  updatedAt: NOW - 10_000,
};

function base(): FilamentSyncState {
  return {
    profiles: { [P]: { PLA: getDefaultProfile(P, "PLA"), PETG: getDefaultProfile(P, "PETG") } },
    customFilaments: [],
    deletedCustomFilaments: {},
  };
}

describe("multi-device merging", () => {
  test("two devices editing different filaments both keep their edits", () => {
    const account = base();
    const deviceA = structuredClone(account);
    deviceA.profiles[P]!["PLA"] = { ...deviceA.profiles[P]!["PLA"]!, notes: "A", updatedAt: NOW - 5000 };
    const afterA = mergeFilamentState(deviceA, account, NOW);
    // Device B is stale: it never saw A's edit.
    const deviceB = structuredClone(account);
    deviceB.profiles[P]!["PETG"] = { ...deviceB.profiles[P]!["PETG"]!, notes: "B", updatedAt: NOW - 1000 };
    const afterB = mergeFilamentState(deviceB, afterA, NOW);
    expect(afterB.profiles[P]!["PLA"]!.notes).toBe("A");
    expect(afterB.profiles[P]!["PETG"]!.notes).toBe("B");
  });

  test("the newer edit of the same profile wins; untimestamped data counts as oldest", () => {
    const older = base();
    older.profiles[P]!["PLA"] = { ...older.profiles[P]!["PLA"]!, notes: "legacy" };
    const newer = base();
    newer.profiles[P]!["PLA"] = { ...newer.profiles[P]!["PLA"]!, notes: "new", updatedAt: NOW };
    expect(mergeFilamentState(older, newer, NOW).profiles[P]!["PLA"]!.notes).toBe("new");
    expect(mergeFilamentState(newer, older, NOW).profiles[P]!["PLA"]!.notes).toBe("new");
  });

  test("a deleted custom filament stays deleted after a stale device syncs", () => {
    const account = { ...base(), customFilaments: [], deletedCustomFilaments: { "pc blend": NOW - 2000 } };
    const stale = { ...base(), customFilaments: [pc] };
    stale.profiles[P]!["PC Blend"] = getDefaultProfile(P, "PC Blend", [pc]);
    const merged = mergeFilamentState(stale, account, NOW);
    expect(merged.customFilaments).toEqual([]);
    expect(merged.profiles[P]!["PC Blend"]).toBeUndefined();
    expect(merged.deletedCustomFilaments["pc blend"]).toBe(NOW - 2000);
  });

  test("deletion markers expire after 30 days", () => {
    const account = { ...base(), deletedCustomFilaments: { "pc blend": NOW - DELETION_MARKER_TTL_MS - 1 } };
    expect(mergeFilamentState(base(), account, NOW).deletedCustomFilaments).toEqual({});
  });

  test("re-creating a filament after deleting it brings it back", () => {
    const account = { ...base(), deletedCustomFilaments: { "pc blend": NOW - 20_000 } };
    const local = { ...base(), customFilaments: [pc] };
    expect(mergeFilamentState(local, account, NOW).customFilaments.map((f) => f.name)).toEqual(["PC Blend"]);
  });
});

describe("first sign-in", () => {
  test("combines local edits with account data and flags the merge", () => {
    const account = base();
    account.profiles[P]!["PETG"] = { ...account.profiles[P]!["PETG"]!, notes: "account", updatedAt: NOW - 100 };
    const device = { ...base(), customFilaments: [pc] };
    device.profiles[P]!["PLA"] = { ...device.profiles[P]!["PLA"]!, notes: "device", updatedAt: NOW - 50 };
    expect(hasDifferentLocalEdits(device, account)).toBe(true);
    const merged = mergeFilamentState(device, account, NOW);
    expect(merged.profiles[P]!["PLA"]!.notes).toBe("device");
    expect(merged.profiles[P]!["PETG"]!.notes).toBe("account");
    expect(merged.customFilaments.map((f) => f.name)).toEqual(["PC Blend"]);
  });

  test("an untouched device does not trigger the merge message", () => {
    const account = base();
    account.profiles[P]!["PLA"] = { ...account.profiles[P]!["PLA"]!, notes: "x", updatedAt: NOW };
    expect(hasDifferentLocalEdits(base(), account)).toBe(false);
  });
});

describe("account size limits", () => {
  const edited = (notes: string, manufacturer = "") => ({
    ...getDefaultProfile(P, "PLA"),
    notes,
    manufacturer,
    updatedAt: NOW,
  });

  test("uploads reject notes over 2,000, manufacturer over 100 and more than 30 printers", () => {
    const ok = { profiles: { [P]: { PLA: edited("x".repeat(2000), "m".repeat(100)) } }, customFilaments: [] };
    expect(filamentSettingsWriteSchema.safeParse(ok).success).toBe(true);
    const longNotes = { profiles: { [P]: { PLA: edited("x".repeat(2001)) } }, customFilaments: [] };
    const result = filamentSettingsWriteSchema.safeParse(longNotes);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Notes can be at most 2,000 characters.");
    const longMaker = { profiles: { [P]: { PLA: edited("", "m".repeat(101)) } }, customFilaments: [] };
    expect(filamentSettingsWriteSchema.safeParse(longMaker).success).toBe(false);
    const many = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`p${i}`, { PLA: edited("") }]));
    expect(filamentSettingsWriteSchema.safeParse({ profiles: many, customFilaments: [] }).success).toBe(false);
  });

  test("older saved data over the limits still loads with notes shortened", () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${i}`, { PLA: edited("x".repeat(5000), "m".repeat(300)) }]));
    const parsed = filamentSettingsReadSchema.parse({ profiles: many, customFilaments: [], deletedCustomFilaments: null });
    expect(Object.keys(parsed.profiles)).toHaveLength(40);
    expect(parsed.profiles["p0"]!["PLA"]!.notes).toHaveLength(2000);
    expect(parsed.profiles["p0"]!["PLA"]!.manufacturer).toHaveLength(100);
  });

  test("the client trims text and caps printers before uploading", () => {
    const many = Object.fromEntries(Array.from({ length: 35 }, (_, i) => [`p${i}`, { PLA: edited("x".repeat(2500)) }]));
    const prepared = prepareFilamentPush({ profiles: many, customFilaments: [], deletedCustomFilaments: {} });
    expect(Object.keys(prepared.state.profiles)).toHaveLength(30);
    expect(prepared.state.profiles["p0"]!["PLA"]!.notes).toHaveLength(2000);
    expect(prepared.warning).not.toBeNull();
    expect(filamentSettingsWriteSchema.safeParse(prepared.state).success).toBe(true);
  });

  test("untouched default profiles are not uploaded", () => {
    expect(prepareFilamentPush(base()).state.profiles).toEqual({});
  });
});
