import { describe, expect, test } from "vitest";
import { SEARCH_RRF_K } from "@/lib/constants/search";
import { ChunkType } from "@/lib/enums/chunks";
import { fuseByReciprocalRank } from "@/lib/helpers/search/fuse-by-reciprocal-rank";
import type { RankedChunk, RankedItem } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildChunk(id: string, candidateProfileId = "candidate-1"): RankedChunk {
  return {
    id,
    candidateProfileId,
    chunkType: ChunkType.RepoSummary,
    sourceId: `repository-${id}`,
    score: 0,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("fuseByReciprocalRank", () => {
  test("nothing retrieved fuses to nothing", () => {
    expect(fuseByReciprocalRank([])).toEqual([]);
    expect(fuseByReciprocalRank([[], []])).toEqual([]);
  });

  test("a single list keeps its order", () => {
    const fused = fuseByReciprocalRank([
      [buildChunk("a"), buildChunk("b"), buildChunk("c")],
    ]);
    expect(fused.map((chunk) => chunk.id)).toEqual(["a", "b", "c"]);
  });

  test("the top of a list scores exactly 1/(k+1)", () => {
    const [top] = fuseByReciprocalRank([[buildChunk("a"), buildChunk("b")]]);
    expect(top?.fusedScore).toBeCloseTo(1 / (SEARCH_RRF_K + 1), 12);
  });

  // The property the whole hybrid design rests on: two independent retrieval
  // methods agreeing is stronger evidence than one of them being emphatic.
  test("agreement across both lists beats a first place in only one", () => {
    const fused = fuseByReciprocalRank([
      [buildChunk("solo"), buildChunk("agreed")],
      [buildChunk("agreed")],
    ]);
    expect(fused.map((chunk) => chunk.id)).toEqual(["agreed", "solo"]);
  });

  test("a chunk missing from one list still surfaces from the other", () => {
    const fused = fuseByReciprocalRank([[buildChunk("dense")], [buildChunk("sparse")]]);
    expect(fused.map((chunk) => chunk.id).sort()).toEqual(["dense", "sparse"]);
  });

  test("the input lists are not mutated", () => {
    const first = [buildChunk("a"), buildChunk("b")];
    const second = [buildChunk("b")];
    fuseByReciprocalRank([first, second]);
    expect(first.map((chunk) => chunk.id)).toEqual(["a", "b"]);
    expect(second.map((chunk) => chunk.id)).toEqual(["b"]);
  });

  // Without this, tied chunks order by whichever retrieval promise resolved
  // first, so two identical searches return two different rankings.
  test("chunks tied on score order deterministically by id", () => {
    const forwards = fuseByReciprocalRank([[buildChunk("b"), buildChunk("a")]]);
    const backwards = fuseByReciprocalRank([[buildChunk("a"), buildChunk("b")]]);
    const tied = fuseByReciprocalRank([[buildChunk("b")], [buildChunk("a")]]);

    expect(tied.map((chunk) => chunk.id)).toEqual(["a", "b"]);
    expect(forwards[0]?.fusedScore).toBe(backwards[0]?.fusedScore);
  });

  test("candidate and chunk type survive fusion", () => {
    const [fused] = fuseByReciprocalRank([[buildChunk("a", "candidate-9")]]);
    expect(fused?.candidateProfileId).toBe("candidate-9");
    expect(fused?.chunkType).toBe(ChunkType.RepoSummary);
  });

  test("fuses any id-keyed ranking, not only profile chunks", () => {
    const vector: RankedItem[] = [
      { id: "handbook", score: 0.9 },
      { id: "roadmap", score: 0.8 },
    ];
    const fullText: RankedItem[] = [{ id: "roadmap", score: 4.2 }];

    expect(fuseByReciprocalRank([vector, fullText])).toEqual([
      { id: "roadmap", fusedScore: 1 / (SEARCH_RRF_K + 2) + 1 / (SEARCH_RRF_K + 1) },
      { id: "handbook", fusedScore: 1 / (SEARCH_RRF_K + 1) },
    ]);
  });
});
