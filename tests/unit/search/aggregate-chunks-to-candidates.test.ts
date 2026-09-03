import { describe, expect, test } from "vitest";
import {
  SEARCH_EVIDENCE_FAMILY_BONUS,
  SEARCH_MATCHED_CHUNKS_PER_CANDIDATE,
} from "@/lib/constants/search";
import { ChunkType } from "@/lib/enums/chunks";
import { aggregateChunksToCandidates } from "@/lib/helpers/search/aggregate-chunks-to-candidates";
import type { FusedChunk } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

type ChunkOverrides = {
  id: string;
  candidateProfileId: string;
  fusedScore: number;
  chunkType?: ChunkType;
};

function buildChunk(overrides: ChunkOverrides): FusedChunk {
  return {
    id: overrides.id,
    candidateProfileId: overrides.candidateProfileId,
    chunkType: overrides.chunkType ?? ChunkType.CommitCluster,
    sourceId: `source-${overrides.id}`,
    fusedScore: overrides.fusedScore,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("aggregateChunksToCandidates", () => {
  // The reason the score is a max rather than a sum: summing measures how much
  // someone commits, which is not what the recruiter asked about.
  test("forty weak chunks do not outrank three strong ones", () => {
    const prolific = Array.from({ length: 40 }, (_, index) =>
      buildChunk({
        id: `prolific-${index}`,
        candidateProfileId: "prolific",
        fusedScore: 0.001,
      }),
    );
    const focused = Array.from({ length: 3 }, (_, index) =>
      buildChunk({
        id: `focused-${index}`,
        candidateProfileId: "focused",
        fusedScore: 0.016,
      }),
    );

    const aggregated = aggregateChunksToCandidates([...prolific, ...focused]);

    expect(aggregated.map((candidate) => candidate.candidateProfileId)).toEqual([
      "focused",
      "prolific",
    ]);
  });

  test("a candidate scores their best chunk, not their total", () => {
    const [candidate] = aggregateChunksToCandidates([
      buildChunk({ id: "a", candidateProfileId: "one", fusedScore: 0.02 }),
      buildChunk({ id: "b", candidateProfileId: "one", fusedScore: 0.01 }),
    ]);
    expect(candidate?.score).toBeCloseTo(0.02, 12);
  });

  test("two chunks of the same type earn no breadth bonus", () => {
    const [candidate] = aggregateChunksToCandidates([
      buildChunk({
        id: "a",
        candidateProfileId: "one",
        fusedScore: 0.02,
        chunkType: ChunkType.CommitCluster,
      }),
      buildChunk({
        id: "b",
        candidateProfileId: "one",
        fusedScore: 0.02,
        chunkType: ChunkType.CommitCluster,
      }),
    ]);
    expect(candidate?.matchedEvidenceFamilyCount).toBe(1);
    expect(candidate?.score).toBeCloseTo(0.02, 12);
  });

  // The whole point of families: a claim is decomposed from the same prose as the
  // role chunk, so rewarding the pair would pay a document for agreeing with itself.
  test("a claim beside the role it came from earns nothing", () => {
    const [candidate] = aggregateChunksToCandidates([
      buildChunk({
        id: "a",
        candidateProfileId: "one",
        fusedScore: 0.02,
        chunkType: ChunkType.ResumeExperience,
      }),
      buildChunk({
        id: "b",
        candidateProfileId: "one",
        fusedScore: 0.02,
        chunkType: ChunkType.ClaimStatement,
      }),
    ]);
    expect(candidate?.matchedEvidenceFamilyCount).toBe(1);
    expect(candidate?.score).toBeCloseTo(0.02, 12);
  });

  // The resume says it and the code shows it — that agreement is the signal.
  test("matching a second evidence family adds exactly one bonus step", () => {
    const [candidate] = aggregateChunksToCandidates([
      buildChunk({
        id: "a",
        candidateProfileId: "one",
        fusedScore: 0.02,
        chunkType: ChunkType.ResumeExperience,
      }),
      buildChunk({
        id: "b",
        candidateProfileId: "one",
        fusedScore: 0.02,
        chunkType: ChunkType.RepoSummary,
      }),
    ]);
    expect(candidate?.score).toBeCloseTo(0.02 + SEARCH_EVIDENCE_FAMILY_BONUS, 12);
  });

  test("the bonus saturates rather than growing with every source", () => {
    const types = [
      ChunkType.ResumeExperience,
      ChunkType.ResumeSummary,
      ChunkType.RepoSummary,
      ChunkType.CommitCluster,
      ChunkType.ClaimStatement,
    ];
    const [candidate] = aggregateChunksToCandidates(
      types.map((chunkType, index) =>
        buildChunk({
          id: `chunk-${index}`,
          candidateProfileId: "one",
          fusedScore: 0.02,
          chunkType,
        }),
      ),
    );

    expect(candidate?.matchedEvidenceFamilyCount).toBe(2);
    expect(candidate?.score).toBeCloseTo(0.02 + SEARCH_EVIDENCE_FAMILY_BONUS, 12);
  });

  // Without diversification a profile's claim chunks take every slot, and the
  // reranker is handed three one-line assertions instead of a rounded document.
  test("high-scoring claims still leave room for another source", () => {
    const claims = Array.from({ length: 10 }, (_, index) =>
      buildChunk({
        id: `claim-${index}`,
        candidateProfileId: "one",
        fusedScore: 0.03,
        chunkType: ChunkType.ClaimStatement,
      }),
    );
    const [candidate] = aggregateChunksToCandidates([
      ...claims,
      buildChunk({
        id: "repo",
        candidateProfileId: "one",
        fusedScore: 0.001,
        chunkType: ChunkType.RepoSummary,
      }),
    ]);

    expect(
      candidate?.matchedChunks.map((chunk) => chunk.chunkType),
    ).toContain(ChunkType.RepoSummary);
    // The best chunk still leads; diversity fills the slots after it.
    expect(candidate?.matchedChunks[0]?.chunkType).toBe(
      ChunkType.ClaimStatement,
    );
  });

  test("forty weak claims do not outrank three strong chunks", () => {
    const noisy = Array.from({ length: 40 }, (_, index) =>
      buildChunk({
        id: `noisy-${index}`,
        candidateProfileId: "noisy",
        fusedScore: 0.001,
        chunkType: ChunkType.ClaimStatement,
      }),
    );
    const strong = Array.from({ length: 3 }, (_, index) =>
      buildChunk({
        id: `strong-${index}`,
        candidateProfileId: "strong",
        fusedScore: 0.016,
      }),
    );

    expect(
      aggregateChunksToCandidates([...noisy, ...strong]).map(
        (candidate) => candidate.candidateProfileId,
      ),
    ).toEqual(["strong", "noisy"]);
  });

  // RRF scores are rank-derived and tie constantly, so without the id tiebreak
  // two identical searches would show different evidence for the same person.
  test("matched chunks are stable when tied inputs are reordered", () => {
    const chunks = [
      buildChunk({ id: "c", candidateProfileId: "one", fusedScore: 0.02 }),
      buildChunk({ id: "a", candidateProfileId: "one", fusedScore: 0.02 }),
      buildChunk({ id: "b", candidateProfileId: "one", fusedScore: 0.02 }),
      buildChunk({ id: "d", candidateProfileId: "one", fusedScore: 0.02 }),
    ];
    const [forward] = aggregateChunksToCandidates(chunks);
    const [reversed] = aggregateChunksToCandidates([...chunks].reverse());

    expect(forward?.matchedChunks.map((chunk) => chunk.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(reversed?.matchedChunks.map((chunk) => chunk.id)).toEqual(
      forward?.matchedChunks.map((chunk) => chunk.id),
    );
  });

  // A tiebreak, not a second ranking signal.
  test("breadth cannot promote a materially worse match", () => {
    const aggregated = aggregateChunksToCandidates([
      buildChunk({
        id: "broad-a",
        candidateProfileId: "broad",
        fusedScore: 0.01,
        chunkType: ChunkType.ResumeExperience,
      }),
      buildChunk({
        id: "broad-b",
        candidateProfileId: "broad",
        fusedScore: 0.01,
        chunkType: ChunkType.RepoSummary,
      }),
      buildChunk({
        id: "deep",
        candidateProfileId: "deep",
        fusedScore: 0.02,
        chunkType: ChunkType.CommitCluster,
      }),
    ]);

    expect(aggregated[0]?.candidateProfileId).toBe("deep");
  });

  test("retained chunks are capped and ordered by fused score", () => {
    const [candidate] = aggregateChunksToCandidates([
      buildChunk({ id: "third", candidateProfileId: "one", fusedScore: 0.01 }),
      buildChunk({ id: "first", candidateProfileId: "one", fusedScore: 0.03 }),
      buildChunk({ id: "fourth", candidateProfileId: "one", fusedScore: 0.005 }),
      buildChunk({ id: "second", candidateProfileId: "one", fusedScore: 0.02 }),
    ]);

    expect(candidate?.matchedChunks).toHaveLength(
      SEARCH_MATCHED_CHUNKS_PER_CANDIDATE,
    );
    expect(candidate?.matchedChunks.map((chunk) => chunk.id)).toEqual([
      "first",
      "second",
      "third",
    ]);
  });

  test("candidates tied on score order deterministically", () => {
    const aggregated = aggregateChunksToCandidates([
      buildChunk({ id: "b", candidateProfileId: "zulu", fusedScore: 0.02 }),
      buildChunk({ id: "a", candidateProfileId: "alpha", fusedScore: 0.02 }),
    ]);
    expect(aggregated.map((candidate) => candidate.candidateProfileId)).toEqual([
      "alpha",
      "zulu",
    ]);
  });

  test("nothing fused aggregates to nobody", () => {
    expect(aggregateChunksToCandidates([])).toEqual([]);
  });
});
