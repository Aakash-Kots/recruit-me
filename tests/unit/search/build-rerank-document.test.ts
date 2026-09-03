import { describe, expect, test } from "vitest";
import { SEARCH_RERANK_DOCUMENT_MAX_CHARACTERS } from "@/lib/constants/search";
import { ChunkType } from "@/lib/enums/chunks";
import { buildRerankDocument } from "@/lib/helpers/search/build-rerank-document";
import type { CandidateMatch, MatchedChunk } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

type CandidateOverrides = {
  name?: string;
  headline?: string | null;
  chunkContents?: string[];
};

function buildCandidate(overrides: CandidateOverrides = {}): CandidateMatch {
  const chunkContents = overrides.chunkContents ?? ["Rewrote the gateway in Go."];
  const matchedChunks: MatchedChunk[] = chunkContents.map((content, index) => ({
    id: `chunk-${index}`,
    candidateProfileId: "candidate-1",
    chunkType: ChunkType.CommitCluster,
    sourceId: `repository-1:2024-Q1`,
    fusedScore: 0.02,
    content,
  }));

  return {
    candidateProfileId: "candidate-1",
    userId: "user-1",
    name: overrides.name ?? "Dana Okafor",
    headline: overrides.headline === undefined ? "Backend engineer" : overrides.headline,
    location: null,
    yearsExperience: null,
    score: 0.02,
    matchedChunks,
    matchedEvidenceFamilyCount: 1,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRerankDocument", () => {
  test("the matched chunks are what the reranker reads", () => {
    const document = buildRerankDocument(
      buildCandidate({ chunkContents: ["Sharded the ledger.", "Ran the oncall."] }),
    );

    expect(document).toContain("Sharded the ledger.");
    expect(document).toContain("Ran the oncall.");
    expect(document).toContain("Backend engineer");
  });

  // Retrieval deliberately keeps a candidate whose chunks all dropped during
  // hydration, and a headline is nullable — so without the name fallback this
  // would hand Voyage a blank document to score.
  test("a candidate with no headline and no chunks still has a document", () => {
    const document = buildRerankDocument(
      buildCandidate({ headline: null, chunkContents: [] }),
    );

    expect(document).toBe("Dana Okafor");
  });

  test("a blank headline does not become a blank line", () => {
    const document = buildRerankDocument(
      buildCandidate({ headline: "   ", chunkContents: ["Shipped it."] }),
    );

    expect(document).toBe("Dana Okafor\n\nShipped it.");
  });

  // Document length is the whole cost lever in Voyage's billing formula.
  test("a pathological chunk cannot blow the document budget", () => {
    const document = buildRerankDocument(
      buildCandidate({
        chunkContents: ["x".repeat(SEARCH_RERANK_DOCUMENT_MAX_CHARACTERS * 2)],
      }),
    );

    expect(document).toHaveLength(SEARCH_RERANK_DOCUMENT_MAX_CHARACTERS);
  });
});
