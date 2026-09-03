import { describe, expect, test } from "vitest";
import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { buildResumeExperienceChunk } from "@/lib/helpers/chunks/build-resume-experience-chunk";
import type { BuiltChunk, ResumeExperienceChunkSource } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-02T00:00:00Z");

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

function buildChunk(
  overrides: Partial<ResumeExperienceChunkSource> = {},
  normalizedSkillNames: string[] = [],
): BuiltChunk {
  return buildResumeExperienceChunk({
    experience: buildExperience(overrides),
    normalizedSkillNames,
    now: NOW,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildResumeExperienceChunk", () => {
  test("the heading carries title, company, and period", () => {
    const chunk = buildChunk();

    expect(chunk.content).toContain(
      "Senior Backend Engineer at Acme (Jan 2022 – Mar 2024)",
    );
    expect(chunk.content).toContain("Built settlement infrastructure in Go.");
    expect(chunk.chunkType).toBe(ChunkType.ResumeExperience);
    expect(chunk.sourceId).toBe("experience-1");
  });

  test("an ongoing role reads as Present rather than an invented end date", () => {
    const chunk = buildChunk({ endedOn: null, isCurrent: true });

    expect(chunk.content).toContain("(Jan 2022 – Present)");
  });

  // Resumes routinely give no dates at all, and a fabricated range would be
  // embedded as though the candidate had stated it.
  test("a dateless role omits the period entirely", () => {
    const chunk = buildChunk({ startedOn: null, endedOn: null });

    expect(chunk.content).toContain("Senior Backend Engineer at Acme\n");
    expect(chunk.content).not.toContain("(");
    expect(chunk.occurredAt).toBeNull();
  });

  test("a role with no description still produces its heading", () => {
    const chunk = buildChunk({ description: null });

    expect(chunk.content).toBe(
      "Senior Backend Engineer at Acme (Jan 2022 – Mar 2024)",
    );
  });

  test("occurredAt is the end date, falling back to the start", () => {
    expect(buildChunk().occurredAt).toEqual(new Date("2024-03-01T00:00:00Z"));
    expect(buildChunk({ endedOn: null }).occurredAt).toEqual(
      new Date("2022-01-15T00:00:00Z"),
    );
  });

  // Dating an ongoing role to its start would make a long-held current job the
  // oldest thing on the profile, which is the reverse of what it is.
  test("an ongoing role is dated to now, not to when it started", () => {
    const chunk = buildChunk({ endedOn: null, isCurrent: true });

    expect(chunk.occurredAt).toEqual(NOW);
  });

  // A resume that names an end date and still flags the role current is
  // contradictory; treating it as ongoing matches how the heading renders it.
  test("a current role outranks a stale end date", () => {
    const chunk = buildChunk({ isCurrent: true });

    expect(chunk.occurredAt).toEqual(NOW);
  });

  test("languages come from skills the description actually names", () => {
    const chunk = buildChunk({}, ["go", "rust"]);

    expect(chunk.languages).toEqual(["go"]);
  });

  test("an oversized description is truncated to the embedding ceiling", () => {
    const chunk = buildChunk({
      description: "a".repeat(CHUNK_MAX_CHARACTERS * 2),
    });

    expect(chunk.content).toHaveLength(CHUNK_MAX_CHARACTERS);
  });
});
