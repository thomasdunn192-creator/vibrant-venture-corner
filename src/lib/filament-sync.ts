import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { fetchFilamentSettings, pushFilamentSettings } from "./filament-sync.functions";
import {
  hasDifferentLocalEdits,
  mergeFilamentState,
  prepareFilamentPush,
  serializeFilamentState,
  type FilamentSyncState,
} from "./filament-sync-state";

const CLOUD_WRITE_DEBOUNCE_MS = 1500;
const REFRESH_MIN_INTERVAL_MS = 60_000;
const RETRY_DELAYS_MS = [2000, 5000, 15000];
const MERGE_NOTICE_KEY = "printops-filament-merge-notice";

export type FilamentAccountSyncStatus = "idle" | "synced" | "error";

interface SyncArgs {
  hydrated: boolean;
  state: FilamentSyncState;
  applyRemoteFilamentState: (remote: FilamentSyncState) => void;
}

const EMPTY: FilamentSyncState = { profiles: {}, customFilaments: [], deletedCustomFilaments: {} };

function noticeAlreadyShown(userId: string) {
  try {
    return localStorage.getItem(`${MERGE_NOTICE_KEY}:${userId}`) === "1";
  } catch {
    return false;
  }
}
function rememberNotice(userId: string) {
  try {
    localStorage.setItem(`${MERGE_NOTICE_KEY}:${userId}`, "1");
  } catch {
    /* storage unavailable */
  }
}

/** Mirrors filament state for signed-in users with newest-wins merging; guests stay local. */
export function useFilamentProfileSync({ hydrated, state, applyRemoteFilamentState }: SyncArgs) {
  const [userId, setUserId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<FilamentAccountSyncStatus>("idle");
  const [warning, setWarning] = useState<string | null>(null);
  const [mergedNotice, setMergedNotice] = useState(false);
  const pull = useServerFn(fetchFilamentSettings);
  const push = useServerFn(pushFilamentSettings);

  const stateRef = useRef(state);
  stateRef.current = state;
  const userRef = useRef<string | null>(null);
  const firstDone = useRef(false);
  const busy = useRef(false);
  const pending = useRef(false);
  const lastSynced = useRef<string | null>(null);
  const lastPullAt = useRef(0);
  const retries = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current += 1;
    firstDone.current = false;
    pending.current = false;
    lastSynced.current = null;
    lastPullAt.current = 0;
    retries.current = 0;
    if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    retryTimer.current = null;
    setReady(false);
    setStatus("idle");
    setWarning(null);
    setMergedNotice(false);
  }, []);

  useEffect(() => {
    let active = true;
    const handle = (id: string | null) => {
      if (!active) return;
      if (id !== userRef.current) {
        userRef.current = id;
        reset();
        setUserId(id);
      }
    };
    void supabase.auth.getSession().then(({ data }) => handle(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) =>
      handle(session?.user.id ?? null),
    );
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [reset]);

  /** Pull, merge newest-wins, then upload the merged result when the account differs. */
  const syncNow = useCallback(async () => {
    const owner = userRef.current;
    if (!owner) return;
    if (busy.current) {
      pending.current = true;
      return;
    }
    busy.current = true;
    const gen = generation.current;
    const initial = !firstDone.current;
    try {
      const remote = await pull({});
      if (gen !== generation.current) return;
      lastPullAt.current = Date.now();
      const local = stateRef.current;
      const remoteState = remote ?? EMPTY;
      if (initial && remote && hasDifferentLocalEdits(local, remote) && !noticeAlreadyShown(owner)) {
        rememberNotice(owner);
        setMergedNotice(true);
      }
      const merged = mergeFilamentState(local, remoteState);
      if (remote) applyRemoteFilamentState(remoteState);
      firstDone.current = true;
      setReady(true);
      lastSynced.current = serializeFilamentState(merged);
      const prepared = prepareFilamentPush(merged);
      setWarning(prepared.warning);
      if (!remote || serializeFilamentState(prepared.state) !== serializeFilamentState(remoteState)) {
        await push({ data: prepared.state });
        if (gen !== generation.current) return;
        setStatus("synced");
      } else {
        setStatus((s) => (s === "error" ? "synced" : s));
      }
      retries.current = 0;
    } catch {
      if (gen !== generation.current) return;
      // A failed first pull blocks uploads so account data is never overwritten blindly.
      setStatus("error");
      lastSynced.current = null;
      const delay = RETRY_DELAYS_MS[retries.current];
      if (delay !== undefined) {
        retries.current += 1;
        retryTimer.current = window.setTimeout(() => void syncNow(), delay);
      }
    } finally {
      busy.current = false;
      if (pending.current && gen === generation.current) {
        pending.current = false;
        void syncNow();
      }
    }
  }, [pull, push, applyRemoteFilamentState]);

  // First pull per sign-in, before any account writes.
  useEffect(() => {
    if (hydrated && userId && !firstDone.current) void syncNow();
  }, [hydrated, userId, syncNow]);

  // Debounced: every edit re-pulls, merges and pushes 1.5 s after typing stops.
  const serialized = serializeFilamentState(state);
  useEffect(() => {
    if (!hydrated || !userId || !ready) return;
    if (serialized === lastSynced.current) return;
    setStatus((s) => (s === "synced" ? "idle" : s));
    const timer = window.setTimeout(() => {
      retries.current = 0;
      if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
      void syncNow();
    }, CLOUD_WRITE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [hydrated, userId, ready, serialized, syncNow]);

  // Pick up other devices' edits when the user comes back, at most once a minute.
  useEffect(() => {
    if (!userId || !ready) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPullAt.current < REFRESH_MIN_INTERVAL_MS) return;
      void syncNow();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [userId, ready, syncNow]);

  return {
    signedIn: userId !== null,
    status,
    warning,
    mergedNotice,
    dismissMergedNotice: useCallback(() => setMergedNotice(false), []),
  };
}
