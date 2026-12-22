/**
 * The clock on a host without crons (Cloady). Vercel runs vercel.json's crons; here the server does, by calling the same
 * path on itself with CRON_SECRET, as Vercel's cron does (api/cron.ts checks `Authorization: Bearer <CRON_SECRET>`).
 * Plus the daily rebuild that .github/workflows/refresh-instagram.yml asks of Vercel at 06:00 UTC (the Instagram tiles
 * are fetched at build time): here a redeploy through api/_deploy-hook.ts.
 *
 * Off unless TIMER=on. On move day it is switched on in the same step that turns Vercel's crons off, so the jobs never run
 * on both hosts (docs/CLOADY.md). Each job's last slot is kept in FILES_DIR/.timer.json: a restart never runs a slot twice,
 * and a slot missed by a restart still runs within 6 hours.
 */
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { daily } from './router.js';

export type Job = { name: string; minute: number; hour: number; run: () => Promise<unknown> };
const LATE = 6 * 3_600_000;

/** The day (UTC) whose slot is due at `now`, or null. Due from its minute for 6 hours. */
export function slotOf(job: { minute: number; hour: number }, now: Date): string | null {
  for (const back of [0, 1]) {
    const due = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back, job.hour, job.minute);
    if (+now >= due && +now - due < LATE) return new Date(due).toISOString().slice(0, 16);
  }
  return null;
}

/** vercel.json's crons as jobs. A schedule that isn't daily is refused loudly, never guessed. */
export function cronJobs(crons: { path: string; schedule: string }[], call: (path: string) => Promise<unknown>): Job[] {
  return crons.map((c) => {
    const d = daily(c.schedule);
    if (!d) throw new Error(`timer: ${c.path} has the schedule "${c.schedule}", which this clock can't keep (daily "M H * * *" only)`);
    return { name: c.path, ...d, run: () => call(c.path) };
  });
}

export function makeTimer(jobs: Job[], stateFile: string, log = console) {
  let done: Record<string, string> = {};
  try { done = JSON.parse(readFileSync(stateFile, 'utf8')); } catch { /* first start */ }
  const running = new Set<string>(), inflight = new Set<Promise<unknown>>();
  const save = () => {
    try { mkdirSync(join(stateFile, '..'), { recursive: true }); writeFileSync(`${stateFile}.part`, JSON.stringify(done)); renameSync(`${stateFile}.part`, stateFile); }
    catch (e) { log.error('timer: could not keep its slots:', (e as Error).message); }
  };
  async function look(now = new Date()) {
    await Promise.all(jobs.map(async (j) => {
      const slot = slotOf(j, now);
      if (!slot || done[j.name] === slot || running.has(j.name)) return;
      running.add(j.name);
      done[j.name] = slot; save(); // Taken before it runs: one that breaks off runs again in its next slot, never twice in one.
      log.log(`timer: ${j.name} for ${slot}`);
      const p = j.run().catch((e) => log.error(`timer: ${j.name} failed:`, (e as Error)?.message ?? e));
      inflight.add(p);
      try { await p; } finally { inflight.delete(p); running.delete(j.name); }
    }));
  }
  let handle: ReturnType<typeof setInterval> | null = null;
  return {
    look,
    start(every = 60_000) { if (!handle) { handle = setInterval(() => void look(), every); setTimeout(() => void look(), Math.min(every, 5000)); } },
    stop() { if (handle) clearInterval(handle); handle = null; return Promise.allSettled([...inflight]); },
  };
}
