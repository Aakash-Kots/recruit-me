import { mkdir, open, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Which lockfile to hold, and how long to wait for it and trust a holder. */
export type FileLockInput = {
  lockFile: string;
  /** Give up acquiring after this long; defaults to 10 seconds. */
  acquireTimeoutMs?: number;
  /** A lock older than this is a crashed holder and gets stolen; defaults to 30 seconds. */
  staleMs?: number;
};

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** Thrown when another process held the lock past the acquire timeout. */
export class FileLockTimeoutError extends Error {
  constructor(lockFile: string) {
    super(`Timed out acquiring the Kismet lock ${lockFile}.`);
    this.name = "FileLockTimeoutError";
  }
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Hooks fire async and briefly overlap, so a held lock is usually released
// within milliseconds.
const DEFAULT_STALE_LOCK_MS = 30_000;
const DEFAULT_ACQUIRE_TIMEOUT_MS = 10_000;
const RETRY_INTERVAL_MS = 50;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `wx` fails if the file exists, which is the exclusive create that makes the
// lockfile an atomic mutex across concurrent processes.
async function tryAcquire(lockFile: string): Promise<boolean> {
  try {
    const handle = await open(lockFile, "wx");
    await handle.close();
    return true;
  } catch {
    return false;
  }
}

async function stealIfStale(lockFile: string, staleMs: number): Promise<void> {
  try {
    const info = await stat(lockFile);
    if (Date.now() - info.mtimeMs > staleMs) {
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

// Always released, even when the body throws.
/** Run `body` while holding an advisory lockfile shared by concurrent CLI processes. */
export async function withFileLock<T>(
  {
    lockFile,
    acquireTimeoutMs = DEFAULT_ACQUIRE_TIMEOUT_MS,
    staleMs = DEFAULT_STALE_LOCK_MS,
  }: FileLockInput,
  body: () => Promise<T>,
): Promise<T> {
  await mkdir(dirname(lockFile), { recursive: true });

  const deadline = Date.now() + acquireTimeoutMs;
  while (!(await tryAcquire(lockFile))) {
    if (Date.now() > deadline) {
      throw new FileLockTimeoutError(lockFile);
    }
    await stealIfStale(lockFile, staleMs);
    await sleep(RETRY_INTERVAL_MS);
  }

  try {
    return await body();
  } finally {
    await rm(lockFile, { force: true });
  }
}
