import { describe, expect, test } from "vitest";
import {
  SEARCH_CHUNK_TYPE_BONUS,
  SEARCH_CHUNK_TYPE_BONUS_MAX_TYPES,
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
    expect(candidate?.matchedChunkTypeCount).toBe(1);
    expect(candidate?.score).toBeCloseTo(0.02, 12);
  });

  // The resume says it and the code shows it — that agreement is the signal.
  test("matching a second chunk type adds exactly one bonus step", () => {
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
    expect(candidate?.score).toBeCloseTo(0.02 + SEARCH_CHUNK_TYPE_BONUS, 12);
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

    const saturated =
      (SEARCH_CHUNK_TYPE_BONUS_MAX_TYPES - 1) * SEARCH_CHUNK_TYPE_BONUS;
    expect(candidate?.matchedChunkTypeCount).toBe(types.length);
    expect(candidate?.score).toBeCloseTo(0.02 + saturated, 12);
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
