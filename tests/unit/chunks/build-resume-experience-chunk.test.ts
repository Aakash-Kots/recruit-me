import { describe, expect, test } from "vitest";
import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { buildResumeExperienceChunk } from "@/lib/helpers/chunks/build-resume-experience-chunk";
import type { ResumeExperienceChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildExperience(
  overrides: Partial<ResumeExperienceChunkSource> = {},
): ResumeExperienceChunkSource {
  return {
    id: "experience-1",
    title: "Senior Backend Engineer",
    companyName: "Acme",
    startedOn: new Date("2022-01-15T00:00:00Z"),
    endedOn: new Date("2024-03-01T00:00:00Z"),
    isCurrent: false,
    description: "Built settlement infrastructure in Go.",
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildResumeExperienceChunk", () => {
  test("the heading carries title, company, and period", () => {
    const chunk = buildResumeExperienceChunk(buildExperience(), []);

    expect(chunk.content).toContain(
      "Senior Backend Engineer at Acme (Jan 2022 – Mar 2024)",
    );
    expect(chunk.content).toContain("Built settlement infrastructure in Go.");
    expect(chunk.chunkType).toBe(ChunkType.ResumeExperience);
    expect(chunk.sourceId).toBe("experience-1");
  });

  test("an ongoing role reads as Present rather than an invented end date", () => {
    const chunk = buildResumeExperienceChunk(
      buildExperience({ endedOn: null, isCurrent: true }),
      [],
    );

    expect(chunk.content).toContain("(Jan 2022 – Present)");
  });

  // Resumes routinely give no dates at all, and a fabricated range would be
  // embedded as though the candidate had stated it.
  test("a dateless role omits the period entirely", () => {
    const chunk = buildResumeExperienceChunk(
      buildExperience({ startedOn: null, endedOn: null }),
      [],
    );

    expect(chunk.content).toContain("Senior Backend Engineer at Acme\n");
    expect(chunk.content).not.toContain("(");
    expect(chunk.occurredAt).toBeNull();
  });

  test("a role with no description still produces its heading", () => {
    const chunk = buildResumeExperienceChunk(
      buildExperience({ description: null }),
      [],
    );

    expect(chunk.content).toBe(
      "Senior Backend Engineer at Acme (Jan 2022 – Mar 2024)",
    );
  });

  test("occurredAt is the end date, falling back to the start", () => {
    expect(buildResumeExperienceChunk(buildExperience(), []).occurredAt).toEqual(
      new Date("2024-03-01T00:00:00Z"),
    );
    expect(
      buildResumeExperienceChunk(buildExperience({ endedOn: null }), [])
        .occurredAt,
    ).toEqual(new Date("2022-01-15T00:00:00Z"));
  });

  test("languages come from skills the description actually names", () => {
    const chunk = buildResumeExperienceChunk(buildExperience(), [
      "go",
      "rust",
    ]);

    expect(chunk.languages).toEqual(["go"]);
  });

  test("an oversized description is truncated to the embedding ceiling", () => {
    const chunk = buildResumeExperienceChunk(
      buildExperience({ description: "a".repeat(CHUNK_MAX_CHARACTERS * 2) }),
      [],
    );

    expect(chunk.content).toHaveLength(CHUNK_MAX_CHARACTERS);
  });
});
