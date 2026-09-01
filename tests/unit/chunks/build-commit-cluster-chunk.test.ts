import { describe, expect, test } from "vitest";
import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { buildCommitClusterChunk } from "@/lib/helpers/chunks/build-commit-cluster-chunk";
import type { CommitClusterChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildSource(
  overrides: Partial<CommitClusterChunkSource> = {},
): CommitClusterChunkSource {
  return {
    githubRepositoryId: "repository-1",
    ownerLogin: "acme",
    name: "payments-gateway",
    windowKey: "2024-Q1",
    commitCount: 142,
    latestAuthoredAt: new Date("2024-03-28T00:00:00Z"),
    languages: ["Go", "PostgreSQL"],
    summary: "Reworked settlement to survive retries, adding idempotency keys.",
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCommitClusterChunk", () => {
  // Repository, window, and count are rendered from rows we hold, so the model
  // can describe the work without being able to misstate which work it was.
  test("the header is deterministic and the prose follows it", () => {
    const chunk = buildCommitClusterChunk(buildSource());

    expect(chunk.content).toBe(
      [
        "acme/payments-gateway — Q1 2024.",
        "142 commits by the candidate. Languages: Go, PostgreSQL.",
        "Reworked settlement to survive retries, adding idempotency keys.",
      ].join("\n"),
    );
    expect(chunk.chunkType).toBe(ChunkType.CommitCluster);
  });

  // The unique index is (chunkType, sourceId, embeddingVersion), so this key is
  // the only thing keeping two candidates' clusters apart.
  test("the source id pairs the repository with its window", () => {
    expect(buildCommitClusterChunk(buildSource()).sourceId).toBe(
      "repository-1:2024-Q1",
    );
  });

  test("occurredAt is the window's last commit, for the retrieval filter", () => {
    expect(buildCommitClusterChunk(buildSource()).occurredAt).toEqual(
      new Date("2024-03-28T00:00:00Z"),
    );
  });

  // Raw in the header, normalized in the column, or a "Golang" filter would reach
  // a repository's summary chunk and miss its clusters.
  test("languages are normalized for the filter column", () => {
    const chunk = buildCommitClusterChunk(
      buildSource({ languages: ["Go", "C++"] }),
    );

    expect(chunk.content).toContain("Languages: Go, C++.");
    expect(chunk.languages).toEqual(["go", "cpp"]);
  });

  test("a repository with no measured languages still renders", () => {
    const chunk = buildCommitClusterChunk(buildSource({ languages: [] }));

    expect(chunk.content).toContain("142 commits by the candidate.\n");
    expect(chunk.content).not.toContain("Languages:");
    expect(chunk.languages).toEqual([]);
  });

  test("an overlong summary is truncated to the chunk ceiling", () => {
    const chunk = buildCommitClusterChunk(
      buildSource({ summary: "x".repeat(CHUNK_MAX_CHARACTERS * 2) }),
    );

    expect(chunk.content).toHaveLength(CHUNK_MAX_CHARACTERS);
  });
});
