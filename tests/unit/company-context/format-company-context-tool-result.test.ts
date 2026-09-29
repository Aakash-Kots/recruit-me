import { describe, expect, test } from "vitest";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import { formatCompanyContextToolResult } from "@/lib/helpers/company-context/format-company-context-tool-result";
import type {
  CompanyContextHit,
  CompanyContextSearchResult,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildHit(
  chunkId: string,
  content = "Rotations are weekly.",
): CompanyContextHit {
  return {
    chunkId,
    documentId: "doc-1",
    documentTitle: "Handbook",
    documentUri: null,
    documentType: CompanyDocumentType.Handbook,
    headingPath: ["On-call"],
    contextPrefix: "Handbook › On-call",
    content,
    fusedScore: 0.03,
    rerankScore: 0.9,
  };
}

function buildResult(hits: CompanyContextHit[]): CompanyContextSearchResult {
  return { hits, isRerankApplied: true };
}

function toSerializedLength(result: CompanyContextSearchResult): number {
  return JSON.stringify(
    formatCompanyContextToolResult(result, Number.POSITIVE_INFINITY),
  ).length;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatCompanyContextToolResult", () => {
  test("keys each hit for citation and keeps only what the model reads", () => {
    expect(
      formatCompanyContextToolResult(
        buildResult([buildHit("chunk-1")]),
        10_000,
      ),
    ).toEqual({
      hits: [
        {
          key: "K:chunk-1",
          document: {
            id: "doc-1",
            title: "Handbook",
            uri: null,
            type: CompanyDocumentType.Handbook,
          },
          headingPath: ["On-call"],
          text: "Rotations are weekly.",
        },
      ],
      isRerankApplied: true,
    });
  });

  test("drops trailing hits before clipping any text", () => {
    const hits = ["chunk-1", "chunk-2", "chunk-3"].map((id) =>
      buildHit(id, "x".repeat(200)),
    );
    const maxChars = toSerializedLength(buildResult(hits.slice(0, 2)));

    const formatted = formatCompanyContextToolResult(
      buildResult(hits),
      maxChars,
    );

    expect(formatted.hits.map((hit) => hit.key)).toEqual([
      "K:chunk-1",
      "K:chunk-2",
    ]);
    expect(formatted.hits.every((hit) => hit.text.length === 200)).toBe(true);
  });

  test("clips the one remaining passage to fit", () => {
    const hit = buildHit("chunk-1", "y".repeat(5_000));
    const maxChars =
      toSerializedLength(buildResult([buildHit("chunk-1", "")])) + 100;

    const formatted = formatCompanyContextToolResult(
      buildResult([hit]),
      maxChars,
    );

    expect(formatted.hits).toHaveLength(1);
    expect(formatted.hits[0]?.text).toBe("y".repeat(100));
    expect(JSON.stringify(formatted).length).toBeLessThanOrEqual(maxChars);
  });

  test("returns no hits when not even an empty passage fits", () => {
    expect(
      formatCompanyContextToolResult(buildResult([buildHit("chunk-1")]), 20)
        .hits,
    ).toEqual([]);
  });

  test("an empty search stays empty", () => {
    expect(formatCompanyContextToolResult(buildResult([]), 10_000)).toEqual({
      hits: [],
      isRerankApplied: true,
    });
  });
});
