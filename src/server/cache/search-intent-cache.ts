import { MODEL_UNION_ALPHA } from "@/lib/constants/models";
import {
  SEARCH_INTENT_CACHE_PREFIX,
  SEARCH_INTENT_CACHE_TTL_SECONDS,
  SEARCH_QUERY_UNDERSTANDING_PROMPT_VERSION,
} from "@/lib/constants/search";
import { type SearchIntent, searchIntentSchema } from "@/lib/schemas";
import { toCacheKey } from "@/server/cache/to-cache-key";
import { redis } from "@/server/redis";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteCachedSearchIntentInput = {
  rawQuery: string;
  intent: SearchIntent;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Derive the cache key for one query under the current rubric and model. */
function toIntentKey(rawQuery: string): string {
  return toCacheKey({
    prefix: SEARCH_INTENT_CACHE_PREFIX,
    parts: [SEARCH_QUERY_UNDERSTANDING_PROMPT_VERSION, MODEL_UNION_ALPHA],
    value: rawQuery,
  });
}

// /////////////////////////////////////////////
/* Cache */
// /////////////////////////////////////////////

// A cache is an optimization, and a search that fails because the optimization is
// down is worse than a slow one. enableOfflineQueue is false on the client, so an
// unreachable Redis rejects on the first command rather than hanging — and that
// first connection error is already logged once by the client itself.
/** Read a previously parsed intent for this query, or nothing at all. */
export async function readCachedSearchIntent(
  rawQuery: string,
): Promise<SearchIntent | null> {
  try {
    const cached = await redis.get(toIntentKey(rawQuery));
    if (cached === null) return null;

    // Revalidated rather than trusted: an entry written before a schema change
    // would otherwise flow on as a wrong shape TypeScript believes is correct.
    const parsed = searchIntentSchema.safeParse(JSON.parse(cached));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Store a parsed intent under its query hash, or give up quietly. */
export async function writeCachedSearchIntent(
  input: WriteCachedSearchIntentInput,
): Promise<void> {
  try {
    await redis.set(
      toIntentKey(input.rawQuery),
      JSON.stringify(input.intent),
      "EX",
      SEARCH_INTENT_CACHE_TTL_SECONDS,
    );
  } catch {
    return;
  }
}
