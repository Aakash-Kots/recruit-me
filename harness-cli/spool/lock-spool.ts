import { mkdir, open, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { assessmentPaths } from "../runtime/paths.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Hooks fire async and briefly overlap, so a held lock is released within
// milliseconds; a lock older than this is a crashed holder and gets stolen.
const STALE_LOCK_MS = 30_000;
const ACQUIRE_TIMEOUT_MS = 10_000;
const RETRY_INTERVAL_MS = 50;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `wx` fails if the file exists, which is the exclusive create that makes the
// lockfile an atomic mutex across concurrent hook processes.
async function tryAcquire(lockFile: string): Promise<boolean> {
  try {
    const handle = await open(lockFile, "wx");
    await handle.close();
    return true;
  } catch {
    return false;
  }
}

async function stealIfStale(lockFile: string): Promise<void> {
  try {
    const info = await stat(lockFile);
    if (Date.now() - info.mtimeMs > STALE_LOCK_MS) {
      await rm(lockFile, { force: true });
    }
  } catch {
    // The holder released it between our failed acquire and this stat; the next
    // acquire attempt will win, so there is nothing to steal.
  }
}

// /////////////////////////////////////////////
/* Lock */
// /////////////////////////////////////////////

// Serializes the whole hook critical section — state update, spool append, and
// flush truncate — so two concurrent hooks never reuse an ordinal or interleave
// a truncate. Always released, even when the body throws.
/** Run `body` while holding this assessment's advisory spool lock. */
export async function withSpoolLock<T>(
  assessmentId: string,
  body: () => Promise<T>,
): Promise<T> {
  const { lockFile } = assessmentPaths(assessmentId);
  await mkdir(dirname(lockFile), { recursive: true });

  const deadline = Date.now() + ACQUIRE_TIMEOUT_MS;
  while (!(await tryAcquire(lockFile))) {
    if (Date.now() > deadline) {
      throw new Error("Timed out acquiring the harness spool lock.");
    }
    await stealIfStale(lockFile);
    await sleep(RETRY_INTERVAL_MS);
  }

  try {
    return await body();
  } finally {
    await rm(lockFile, { force: true });
  }
}
