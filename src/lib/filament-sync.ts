import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import type { CustomFilament, FilamentProfile } from "./filaments";
import { fetchFilamentSettings, pushFilamentSettings } from "./filament-sync.functions";
import { remoteProfilesWithoutConcurrentEdits } from "./filament-sync-state";

const CLOUD_WRITE_DEBOUNCE_MS = 1500;

type Profiles = Record<string, Record<string, FilamentProfile>>;

interface SyncArgs {
  hydrated: boolean;
  profiles: Profiles;
  customFilaments: CustomFilament[];
  applyRemoteFilamentState: (profiles: Profiles, customFilaments: CustomFilament[]) => void;
}

/** Mirrors filament state for signed-in users; guests never make account writes. */
export function useFilamentProfileSync({
  hydrated,
  profiles,
  customFilaments,
  applyRemoteFilamentState,
}: SyncArgs) {
  const [signedIn, setSignedIn] = useState(false);
  const [readyToPush, setReadyToPush] = useState(false);
  const pull = useServerFn(fetchFilamentSettings);
  const push = useServerFn(pushFilamentSettings);
  const pulled = useRef(false);
  const skipNextPush = useRef(false);
  const lastPushed = useRef<string | null>(null);
  const profilesRef = useRef(profiles);
  const customFilamentsRef = useRef(customFilaments);
  profilesRef.current = profiles;
  customFilamentsRef.current = customFilaments;

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.session));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        pulled.current = false;
        skipNextPush.current = false;
        setReadyToPush(false);
        lastPushed.current = null;
      }
      setSignedIn(Boolean(session));
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Pull once per sign-in, before permitting any account writes.
  useEffect(() => {
    if (!hydrated || !signedIn || pulled.current) return;
    pulled.current = true;
    let active = true;
    const profilesAtStart = profilesRef.current;
    const customFilamentsAtStart = customFilamentsRef.current;
    void (async () => {
      try {
        const remote = await pull({});
        if (!active) return;
        if (remote) {
          // Do not overwrite edits typed while the account download was in flight.
          const currentProfiles = profilesRef.current;
          const profilesChanged =
            JSON.stringify(profilesAtStart) !== JSON.stringify(currentProfiles);
          const profilesToApply = remoteProfilesWithoutConcurrentEdits(
            remote.profiles,
            profilesAtStart,
            currentProfiles,
          );
          const customFilamentsChanged =
            JSON.stringify(customFilamentsAtStart) !== JSON.stringify(customFilamentsRef.current);
          const changedDuringPull = profilesChanged || customFilamentsChanged;
          skipNextPush.current = !changedDuringPull;
          applyRemoteFilamentState(
            profilesToApply,
            customFilamentsChanged ? [] : remote.customFilaments,
          );
        }
        setReadyToPush(true);
      } catch {
        // A failed pull must not overwrite account data with local state.
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrated, signedIn, pull, applyRemoteFilamentState]);

  // Coalesce typing into one account write after 1.5 seconds of inactivity.
  useEffect(() => {
    if (!hydrated || !signedIn || !readyToPush) return;
    const serialized = JSON.stringify({ profiles, customFilaments });
    if (skipNextPush.current) {
      skipNextPush.current = false;
      lastPushed.current = serialized;
      return;
    }
    if (serialized === lastPushed.current) return;
    const timer = window.setTimeout(() => {
      lastPushed.current = serialized;
      void push({ data: { profiles, customFilaments } }).catch(() => {
        if (lastPushed.current === serialized) lastPushed.current = null;
      });
    }, CLOUD_WRITE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [hydrated, signedIn, readyToPush, profiles, customFilaments, push]);
}
