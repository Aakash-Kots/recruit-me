import { SEARCH_RERANK_TOP_K } from "@/lib/constants/search";
import { LlmCallStage } from "@/lib/enums/ai";
import { VoyageRequestError } from "@/lib/errors/ai";
import { buildRerankDocument } from "@/lib/helpers/search/build-rerank-document";
import type {
  CandidateMatch,
  RerankedCandidate,
  RerankOutcome,
} from "@/lib/types/search";
import { rerankDocuments } from "@/server/ai/voyage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RerankCandidatesInput = {
  candidates: CandidateMatch[];
  semanticQuery: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Not a zero score: zeroing the relevance term would hand the ranking entirely
// to evidence and recency, which is a worse ordering than the recall one we
// already have. A rank-derived proxy keeps fusion's ordering carrying weight.
/** Keep recall order, scoring it by position, when the reranker is unreachable. */
function toRecallOrder(candidates: CandidateMatch[]): RerankedCandidate[] {
  return candidates
    .slice(0, SEARCH_RERANK_TOP_K)
    .map((candidate, index) => ({
      ...candidate,
      rerankScore: 1 - index / Math.max(1, candidates.length),
    }));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Reorder recalled candidates with a cross-encoder that reads the query and the
 * profile together. This runs before any other stage deliberately: it is the
 * cheapest large precision gain available, and it costs zero generation tokens.
 */
export async function rerankCandidates(
  input: RerankCandidatesInput,
): Promise<RerankOutcome> {
  if (input.candidates.length === 0) {
    return { candidates: [], isRerankApplied: true };
  }

  // Indices are kept aligned with input.candidates, because that is what the
  // reranker's `index` points back at.
  const documents = input.candidates.map(buildRerankDocument);

  try {
    const ranked = await rerankDocuments({
      query: input.semanticQuery,
      documents,
      topK: SEARCH_RERANK_TOP_K,
      stage: LlmCallStage.CandidateRerank,
    });

    // Already sorted by descending score, so position is the new ordering.
    return {
      candidates: ranked.flatMap((document) => {
        const candidate = input.candidates[document.index];
        return candidate === undefined
          ? []
          : [{ ...candidate, rerankScore: document.score }];
      }),
      isRerankApplied: true,
    };
  } catch (error) {
    // A reranker outage degrades precision; it must not empty a search. The
    // error is swallowed here rather than rendered, because VoyageRequestError
    // carries the provider's response body and the page shows AppError messages.
    if (!(error instanceof VoyageRequestError)) throw error;

    console.warn(`[search] Rerank unavailable, keeping recall order: ${error.message}`);
    return { candidates: toRecallOrder(input.candidates), isRerankApplied: false };
  }
}
