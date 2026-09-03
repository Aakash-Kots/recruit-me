import {
  EVAL_INTENT_CACHE_FILE,
  EVAL_RUNS_DIRECTORY,
} from "@/lib/constants/eval";
import {
  type GoldenIntentCache,
  goldenIntentCacheSchema,
  type GoldenQuery,
  goldenQuerySetSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Resolved against the repo root, which is where `bun run` puts the working
// directory. Beside the runner rather than in eval-runs/: the queries are a
// checked-in authored artifact, and the runs directory is ignored.
const GOLDEN_QUERIES_PATH = "scripts/eval/golden-queries.json";

const INTENT_CACHE_PATH = `${EVAL_RUNS_DIRECTORY}/${EVAL_INTENT_CACHE_FILE}`;

// /////////////////////////////////////////////
/* Loaders */
// /////////////////////////////////////////////

/**
 * Read and validate the authored golden set. Parsed rather than trusted: a typo
 * here is a query that measures nothing, and the harness would report it as an
 * honest zero rather than as a broken file.
 */
export async function loadGoldenQueries(): Promise<GoldenQuery[]> {
  const file = Bun.file(GOLDEN_QUERIES_PATH);
  if (!(await file.exists())) {
    throw new Error(`Golden query set not found at ${GOLDEN_QUERIES_PATH}`);
  }

  const parsed = goldenQuerySetSchema.safeParse(await file.json());
  if (!parsed.success) {
    // Every issue, not just the first: a hand-edited file usually has more than
    // one problem, and fixing them one run at a time is needlessly slow.
    const issues = parsed.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`${GOLDEN_QUERIES_PATH} is invalid:\n${issues}`);
  }

  return parsed.data;
}

/**
 * Read cached stage-0 parses, keyed by query id. On disk rather than in Redis:
 * that cache has the wrong TTL and the wrong key for this, and it is
 * `server-only`, so importing it from a script throws before anything is spent.
 */
export async function readGoldenIntents(): Promise<GoldenIntentCache> {
  const file = Bun.file(INTENT_CACHE_PATH);
  if (!(await file.exists())) return {};

  const parsed = goldenIntentCacheSchema.safeParse(await file.json());
  // A cache that no longer matches the schema is discarded rather than repaired.
  // Re-parsing costs a model call; carrying a stale shape costs a wrong metric.
  if (!parsed.success) {
    console.warn(
      `[eval] Discarding unreadable intent cache at ${INTENT_CACHE_PATH}.`,
    );
    return {};
  }

  return parsed.data;
}

/** Persist stage-0 parses so a re-run at a different constant re-pays nothing. */
export async function writeGoldenIntents(
  cache: GoldenIntentCache,
): Promise<void> {
  await Bun.write(INTENT_CACHE_PATH, `${JSON.stringify(cache, null, 2)}\n`);
}
