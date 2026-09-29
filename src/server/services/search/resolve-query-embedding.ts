import { embedQuery } from "@/server/ai/voyage";
import {
  readCachedQueryEmbedding,
  writeCachedQueryEmbedding,
} from "@/server/cache/query-embedding-cache";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Embed a search phrase as a query, reusing a cached vector for the same phrase. */
export async function resolveQueryEmbedding(
  semanticQuery: string,
): Promise<number[]> {
  const cachedEmbedding = await readCachedQueryEmbedding(semanticQuery);
  if (cachedEmbedding !== null) return cachedEmbedding;

  const embedding = await embedQuery({ text: semanticQuery });
  await writeCachedQueryEmbedding({ semanticQuery, embedding });
  return embedding;
}
