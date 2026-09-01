import { describe, expect, test } from "vitest";
import { ChunkType } from "@/lib/enums/chunks";
import { buildResumeSummaryChunk } from "@/lib/helpers/chunks/build-resume-summary-chunk";
import type { ResumeSummaryChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildSource(
  overrides: Partial<ResumeSummaryChunkSource> = {},
): ResumeSummaryChunkSource {
  return {
    resumeId: "resume-1",
    skillNames: ["Go", "Kubernetes"],
    normalizedSkillNames: ["go", "kubernetes"],
    roles: [{ title: "Senior Backend Engineer", companyName: "Acme" }],
    education: [
      {
        institution: "MIT",
        credential: "BS",
        fieldOfStudy: "Computer Science",
      },
    ],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildResumeSummaryChunk", () => {
  test("roles, skills, and education each get a line", () => {
    const chunk = buildResumeSummaryChunk(buildSource());

    expect(chunk.content).toBe(
      [
        "Roles: Senior Backend Engineer at Acme.",
        "Skills: Go, Kubernetes.",
        "Education: BS, Computer Science, MIT.",
      ].join("\n"),
    );
    expect(chunk.chunkType).toBe(ChunkType.ResumeSummary);
    expect(chunk.sourceId).toBe("resume-1");
  });

  test("an empty section is omitted rather than left as an empty label", () => {
    const chunk = buildResumeSummaryChunk(
      buildSource({ education: [], roles: [] }),
    );

    expect(chunk.content).toBe("Skills: Go, Kubernetes.");
  });

  test("a partial education entry drops only the missing parts", () => {
    const chunk = buildResumeSummaryChunk(
      buildSource({
        education: [
          { institution: "MIT", credential: null, fieldOfStudy: null },
        ],
      }),
    );

    expect(chunk.content).toContain("Education: MIT.");
  });

  // The chunk spans a whole career, so no single date describes it, and inventing
  // one would let a recency filter silently exclude the profile.
  test("the profile-level chunk carries no date", () => {
    expect(buildResumeSummaryChunk(buildSource()).occurredAt).toBeNull();
  });

  test("every skill on the resume is filterable, not just the ones in prose", () => {
    expect(buildResumeSummaryChunk(buildSource()).languages).toEqual([
      "go",
      "kubernetes",
    ]);
  });
});
