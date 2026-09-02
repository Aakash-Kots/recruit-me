import {
  CHUNK_EMBEDDING_DIMENSIONS,
  VOYAGE_QUERY_MODEL,
} from "@/lib/constants/chunks";
import {
  SEARCH_QUERY_EMBEDDING_CACHE_PREFIX,
  SEARCH_QUERY_EMBEDDING_CACHE_TTL_SECONDS,
} from "@/lib/constants/search";
import { toCacheKey } from "@/server/cache/to-cache-key";
import { redis } from "@/server/redis";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteCachedQueryEmbeddingInput = {
  semanticQuery: string;
  embedding: number[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMBEDDING_BYTE_LENGTH = CHUNK_EMBEDDING_DIMENSIONS * 4;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keyed on the parsed phrase rather than the raw query, because that is what is
// actually embedded. The model and dimension are inside the digest because a
// vector from the wrong space does not error, it returns garbage rankings.
/** Derive the cache key for one phrase under the current embedding space. */
function toEmbeddingKey(semanticQuery: string): string {
  return toCacheKey({
    prefix: SEARCH_QUERY_EMBEDDING_CACHE_PREFIX,
    parts: [VOYAGE_QUERY_MODEL, CHUNK_EMBEDDING_DIMENSIONS],
    value: semanticQuery,
  });
}

// /////////////////////////////////////////////
/* Cache */
// /////////////////////////////////////////////

// Stored as raw float32 rather than JSON: 1,024 doubles serialize to roughly
// 20 KB against 4 KB of buffer, and pgvector stores float32 anyway, so nothing
// the comparison can see is lost. A cache is an optimization, and a search that
// fails because the optimization is down is worse than a slow one.
/** Read a previously computed vector for this phrase, or nothing at all. */
export async function readCachedQueryEmbedding(
  semanticQuery: string,
): Promise<number[] | null> {
  try {
    const cached = await redis.getBuffer(toEmbeddingKey(semanticQuery));
    if (cached === null) return null;

    // An entry written before a dimension change would otherwise flow on as a
    // vector the query builder accepts and the index cannot match.
    if (cached.byteLength !== EMBEDDING_BYTE_LENGTH) return null;

    return Array.from(
      new Float32Array(
        cached.buffer.slice(
          cached.byteOffset,
          cached.byteOffset + cached.byteLength,
        ),
      ),
    );
  } catch {
    return null;
  }
}

/** Store a query vector under its phrase hash, or give up quietly. */
export async function writeCachedQueryEmbedding(
  input: WriteCachedQueryEmbeddingInput,
): Promise<void> {
  if (input.embedding.length !== CHUNK_EMBEDDING_DIMENSIONS) return;

  try {
    const vector = Float32Array.from(input.embedding);
    await redis.set(
      toEmbeddingKey(input.semanticQuery),
      Buffer.from(vector.buffer),
      "EX",
      SEARCH_QUERY_EMBEDDING_CACHE_TTL_SECONDS,
    );
  } catch {
    return;
  }
}
