import { SEARCH_RERANK_DOCUMENT_MAX_CHARACTERS } from "@/lib/constants/search";
import type { CandidateMatch } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Assemble the text one candidate is reranked on. Their best matching chunks
 * rather than their whole profile: Voyage bills per document token, and the
 * chunks are already the evidence retrieval thought answered this query.
 */
export function buildRerankDocument(candidate: CandidateMatch): string {
  // Never empty. Retrieval deliberately keeps a candidate whose chunks all
  // dropped during hydration, and a headline is nullable, so without the name
  // this could hand the reranker a blank document to score.
  const document = [
    candidate.name,
    candidate.headline,
    ...candidate.matchedChunks.map((chunk) => chunk.content),
  ]
    .filter((part): part is string => part !== null && part.trim().length > 0)
    .join("\n\n");

  return document.slice(0, SEARCH_RERANK_DOCUMENT_MAX_CHARACTERS);
}
