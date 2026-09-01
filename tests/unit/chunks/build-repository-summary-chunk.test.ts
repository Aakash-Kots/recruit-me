import { describe, expect, test } from "vitest";
import { ChunkType } from "@/lib/enums/chunks";
import { buildRepositorySummaryChunk } from "@/lib/helpers/chunks/build-repository-summary-chunk";
import type { RepositoryChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRepository(
  overrides: Partial<RepositoryChunkSource> = {},
): RepositoryChunkSource {
  return {
    id: "repository-1",
    ownerLogin: "acme",
    name: "payments-gateway",
    description: "Retry-safe settlement gateway.",
    topics: ["fintech", "payments"],
    primaryLanguage: "Go",
    languages: [
      { language: "Go", byteCount: 900_000 },
      { language: "Shell", byteCount: 2_000 },
    ],
    pushedAt: new Date("2024-03-01T00:00:00Z"),
    candidateCommitCount: 142,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRepositorySummaryChunk", () => {
  test("the chunk names the repository, its topics, and its activity", () => {
    const chunk = buildRepositorySummaryChunk(buildRepository());

    expect(chunk.content).toContain("acme/payments-gateway");
    expect(chunk.content).toContain("Retry-safe settlement gateway.");
    expect(chunk.content).toContain("Topics: fintech, payments.");
    expect(chunk.content).toContain(
      "142 commits by the candidate. Last active Mar 2024.",
    );
    expect(chunk.chunkType).toBe(ChunkType.RepoSummary);
    expect(chunk.occurredAt).toEqual(new Date("2024-03-01T00:00:00Z"));
  });

  // A repository is not evidence of shell work because it carries a build script.
  test("a language below the byte-share floor is dropped", () => {
    const chunk = buildRepositorySummaryChunk(buildRepository());

    expect(chunk.content).toContain("Languages: Go.");
    expect(chunk.languages).toEqual(["go"]);
  });

  test("the primary language counts even when it is under the floor", () => {
    const chunk = buildRepositorySummaryChunk(
      buildRepository({
        primaryLanguage: "Ruby",
        languages: [
          { language: "JavaScript", byteCount: 990_000 },
          { language: "Ruby", byteCount: 1_000 },
        ],
      }),
    );

    expect(chunk.languages).toEqual(["ruby", "javascript"]);
  });

  test("languages are normalized to the same keys resume skills use", () => {
    const chunk = buildRepositorySummaryChunk(
      buildRepository({
        primaryLanguage: "C++",
        languages: [{ language: "C++", byteCount: 900_000 }],
      }),
    );

    expect(chunk.languages).toEqual(["cpp"]);
  });

  test("a bare repository still produces a chunk", () => {
    const chunk = buildRepositorySummaryChunk(
      buildRepository({
        description: null,
        topics: [],
        primaryLanguage: null,
        languages: [],
        pushedAt: null,
        candidateCommitCount: 0,
      }),
    );

    expect(chunk.content).toBe(
      "acme/payments-gateway\n0 commits by the candidate.",
    );
    expect(chunk.languages).toEqual([]);
    expect(chunk.occurredAt).toBeNull();
  });
});
