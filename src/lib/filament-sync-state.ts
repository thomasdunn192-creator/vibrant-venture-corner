import { isModified, type CustomFilament, type FilamentProfile } from "./filaments";

export type FilamentProfileMap = Record<string, Record<string, FilamentProfile>>;
/** Lowercase custom filament name -> deletion time (ms). */
export type FilamentDeletions = Record<string, number>;

export interface FilamentSyncState {
  profiles: FilamentProfileMap;
  customFilaments: CustomFilament[];
  deletedCustomFilaments: FilamentDeletions;
}

export const DELETION_MARKER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SYNC_NOTES_MAX = 2000;
export const SYNC_MANUFACTURER_MAX = 100;
export const SYNC_MAX_PRINTERS = 30;
const MAX_CUSTOM = 20;

/** Items saved before timestamps existed count as oldest. */
const stamp = (item: { updatedAt?: number } | undefined) =>
  typeof item?.updatedAt === "number" && Number.isFinite(item.updatedAt) ? item.updatedAt : 0;

function pickProfile(local: FilamentProfile | undefined, remote: FilamentProfile | undefined) {
  if (!local) return remote;
  if (!remote) return local;
  const l = stamp(local);
  const r = stamp(remote);
  if (l !== r) return l > r ? local : remote;
  // Equal (often both untimestamped): an edited profile beats an untouched default.
  if (isModified(local) !== isModified(remote)) return isModified(local) ? local : remote;
  return remote;
}

/** Newest-wins merge per profile and per custom filament, honouring deletion markers. */
export function mergeFilamentState(
  local: FilamentSyncState,
  remote: FilamentSyncState,
  now: number = Date.now(),
): FilamentSyncState {
  const deletions: FilamentDeletions = {};
  for (const source of [remote.deletedCustomFilaments, local.deletedCustomFilaments]) {
    for (const [name, at] of Object.entries(source ?? {})) {
      if (!Number.isFinite(at) || now - at > DELETION_MARKER_TTL_MS) continue;
      deletions[name] = Math.max(deletions[name] ?? 0, at);
    }
  }

  const byName = new Map<string, CustomFilament>();
  for (const filament of [...remote.customFilaments, ...local.customFilaments]) {
    const key = filament.name.toLowerCase();
    const existing = byName.get(key);
    if (!existing || stamp(filament) > stamp(existing)) byName.set(key, filament);
  }
  const customFilaments: CustomFilament[] = [];
  for (const [key, filament] of byName) {
    const deletedAt = deletions[key];
    if (deletedAt !== undefined) {
      if (stamp(filament) <= deletedAt) continue;
      delete deletions[key]; // re-created after the deletion
    }
    if (customFilaments.length < MAX_CUSTOM) customFilaments.push(filament);
  }

  const profiles: FilamentProfileMap = {};
  const printerIds = new Set([...Object.keys(remote.profiles), ...Object.keys(local.profiles)]);
  for (const printerId of printerIds) {
    const l = local.profiles[printerId] ?? {};
    const r = remote.profiles[printerId] ?? {};
    const table: Record<string, FilamentProfile> = {};
    for (const type of new Set([...Object.keys(r), ...Object.keys(l)])) {
      if (deletions[type.toLowerCase()] !== undefined) continue;
      const chosen = pickProfile(
        Object.hasOwn(l, type) ? l[type] : undefined,
        Object.hasOwn(r, type) ? r[type] : undefined,
      );
      if (chosen) table[type] = chosen;
    }
    profiles[printerId] = table;
  }
  return { profiles, customFilaments, deletedCustomFilaments: deletions };
}

/** Canonical comparison string, independent of key order. */
export function serializeFilamentState(state: FilamentSyncState): string {
  const sortKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value as object)
          .sort()
          .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
      );
    }
    return value;
  };
  return JSON.stringify(sortKeys(state));
}

/** True when this device holds edits the account doesn't already have. */
export function hasDifferentLocalEdits(local: FilamentSyncState, remote: FilamentSyncState) {
  const remoteNames = new Set(remote.customFilaments.map((f) => f.name.toLowerCase()));
  if (local.customFilaments.some((f) => !remoteNames.has(f.name.toLowerCase()))) return true;
  for (const [printerId, table] of Object.entries(local.profiles)) {
    for (const [type, profile] of Object.entries(table)) {
      if (!isModified(profile) && stamp(profile) === 0) continue;
      const other = remote.profiles[printerId]?.[type];
      if (!other || serializeFilamentState(stripStamp(other)) !== serializeFilamentState(stripStamp(profile))) {
        return true;
      }
    }
  }
  return false;
}

function stripStamp(profile: FilamentProfile): never {
  const { updatedAt: _ignored, ...rest } = profile;
  return rest as never;
}

export interface PreparedPush {
  state: FilamentSyncState;
  /** Plain-language note when something had to be shortened or left out. */
  warning: string | null;
}

/** Trims text and omits untouched defaults so the upload fits the account limits. */
export function prepareFilamentPush(state: FilamentSyncState): PreparedPush {
  let trimmedText = false;
  const tables: [string, Record<string, FilamentProfile>][] = [];
  for (const [printerId, table] of Object.entries(state.profiles)) {
    const kept: Record<string, FilamentProfile> = {};
    for (const [type, profile] of Object.entries(table)) {
      if (!isModified(profile) && stamp(profile) === 0) continue;
      let next = profile;
      if (profile.notes.length > SYNC_NOTES_MAX) {
        next = { ...next, notes: profile.notes.slice(0, SYNC_NOTES_MAX) };
        trimmedText = true;
      }
      if ((profile.manufacturer ?? "").length > SYNC_MANUFACTURER_MAX) {
        next = { ...next, manufacturer: profile.manufacturer!.slice(0, SYNC_MANUFACTURER_MAX) };
        trimmedText = true;
      }
      kept[type] = next;
    }
    if (Object.keys(kept).length > 0) tables.push([printerId, kept]);
  }
  const tooMany = tables.length > SYNC_MAX_PRINTERS;
  const warnings: string[] = [];
  if (trimmedText) warnings.push("Notes over 2,000 characters or manufacturers over 100 were shortened for your account.");
  if (tooMany) warnings.push(`Only ${SYNC_MAX_PRINTERS} printers' filament settings can sync to your account.`);
  return {
    state: {
      ...state,
      profiles: Object.fromEntries(tables.slice(0, SYNC_MAX_PRINTERS)),
    },
    warning: warnings.length ? warnings.join(" ") : null,
  };
}
