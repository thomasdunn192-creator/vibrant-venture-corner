import type { FilamentProfile } from "./filaments";

export type FilamentProfileMap = Record<string, Record<string, FilamentProfile>>;

/** Keeps profiles edited while an account download was in flight. */
export function remoteProfilesWithoutConcurrentEdits(
  remote: FilamentProfileMap,
  atStart: FilamentProfileMap,
  current: FilamentProfileMap,
): FilamentProfileMap {
  const result: FilamentProfileMap = {};
  for (const [printerId, remoteTable] of Object.entries(remote)) {
    for (const [filamentType, remoteProfile] of Object.entries(remoteTable)) {
      const before = atStart[printerId]?.[filamentType];
      const now = current[printerId]?.[filamentType];
      if (JSON.stringify(before) !== JSON.stringify(now)) continue;
      (result[printerId] ??= {})[filamentType] = remoteProfile;
    }
  }
  return result;
}
