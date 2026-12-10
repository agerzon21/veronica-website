import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Where the website stands against the database, and whether an update is
 * running: the one source for every "Update website" control.
 *
 * WHY A HOOK. The Gallery tab's steps card and the Rebuild button on Journal
 * and Integrations all ask the same two questions (is anything waiting, is an
 * update running) and must give the same answer. The old button kept its own
 * local guess, flipped to "Everything is published" the moment it was pressed,
 * and back to "Waiting to publish" on reload, which is how Vero ended up unable
 * to tell whether her click had registered (2026-12-10).
 *
 * The server knows, so it is asked: api/admin/_rebuild-status.ts reports the
 * last click and the live build's time, and an update is running while the
 * click is the newer of the two. While one runs this polls every 15 seconds
 * and ticks the clock every second, so the bar moves and finishes on the real
 * event (the new build going live), never on a timer.
 */

export interface SiteBuild {
  state: 'idle' | 'building' | 'stalled';
  startedAt: string | null;
  typicalSeconds: number;
}

export interface SiteUpdateStatus {
  pending: boolean;
  delta: { photos: number; journal: number } | null;
  build: SiteBuild;
}

export type SiteUpdateNotice =
  | { kind: 'nothing' }
  | { kind: 'started' }
  | { kind: 'done' }
  | { kind: 'cooldown'; seconds: number }
  | { kind: 'needsSetup' }
  | { kind: 'failed'; error?: string };

const POLL_MS = 15_000;
const IDLE_BUILD: SiteBuild = { state: 'idle', startedAt: null, typicalSeconds: 600 };

export function useSiteUpdate({
  adminPassword,
  refreshToken = 0,
  onLive,
}: {
  adminPassword: string;
  /** Bump to re-check, e.g. after publishing photos. */
  refreshToken?: number;
  /** Called once when an update that was running goes live. */
  onLive?: () => void;
}) {
  const [status, setStatus] = useState<SiteUpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SiteUpdateNotice | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const wasBuilding = useRef(false);
  const onLiveRef = useRef(onLive);
  onLiveRef.current = onLive;

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/rebuild-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!(res.ok && data.success)) {
        // Unknown must not read as "nothing to publish".
        setStatus((s) => s ?? { pending: true, delta: null, build: IDLE_BUILD });
        return;
      }
      const build: SiteBuild = data.build ?? IDLE_BUILD;
      setStatus({ pending: !!data.pending, delta: data.delta ?? null, build });
      const running = build.state === 'building';
      if (wasBuilding.current && !running && build.state === 'idle') {
        setNotice({ kind: 'done' });
        onLiveRef.current?.();
      }
      wasBuilding.current = running;
    } catch {
      setStatus((s) => s ?? { pending: true, delta: null, build: IDLE_BUILD });
    }
  }, [adminPassword]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const building = status?.build.state === 'building';
  useEffect(() => {
    if (!building) return;
    const poll = window.setInterval(() => void load(), POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [building, load]);

  const run = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/rebuild', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.skipped) {
        setNotice({ kind: 'nothing' });
        void load();
      } else if (res.ok && data.success) {
        setNotice({ kind: 'started' });
        wasBuilding.current = true;
        setNow(Date.now());
        setStatus((s) => ({
          pending: s?.pending ?? true,
          delta: s?.delta ?? null,
          build: {
            state: 'building',
            startedAt: data.triggeredAt ?? new Date().toISOString(),
            typicalSeconds: s?.build.typicalSeconds ?? 600,
          },
        }));
      } else if (res.status === 409 && typeof data.retryInSeconds === 'number') {
        setNotice({ kind: 'cooldown', seconds: data.retryInSeconds });
        void load();
      } else if (data.needsSetup) {
        setNotice({ kind: 'needsSetup' });
      } else {
        setNotice({ kind: 'failed', error: data.error });
      }
    } catch {
      setNotice({ kind: 'failed' });
    } finally {
      setBusy(false);
    }
  }, [adminPassword, load]);

  const startedMs = status?.build.startedAt ? Date.parse(status.build.startedAt) : NaN;
  const elapsedSeconds = Number.isNaN(startedMs) ? 0 : Math.max(0, Math.round((now - startedMs) / 1000));
  const typicalSeconds = status?.build.typicalSeconds ?? 600;
  // Never reaches the end on time alone: the last stretch is the build going
  // live, and only the server saying so finishes the bar.
  const progress = Math.min(0.95, elapsedSeconds / typicalSeconds);

  return { status, busy, notice, run, reload: load, elapsedSeconds, typicalSeconds, progress };
}
