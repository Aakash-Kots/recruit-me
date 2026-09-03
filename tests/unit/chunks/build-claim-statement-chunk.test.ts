import { describe, expect, test } from "vitest";
import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { buildClaimStatementChunk } from "@/lib/helpers/chunks/build-claim-statement-chunk";
import type {
  ClaimChunkExperience,
  ClaimChunkSource,
} from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2025-06-01T00:00:00.000Z");
const SKILLS = ["go", "kafka", "postgres"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildExperience(
  overrides: Partial<ClaimChunkExperience> = {},
): ClaimChunkExperience {
  return {
    id: "experience-1",
    title: "Senior Backend Engineer",
    companyName: "Acme",
    startedOn: new Date("2022-01-01T00:00:00.000Z"),
    endedOn: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
    displayOrder: 0,
    ...overrides,
  };
}

function buildClaim(overrides: Partial<ClaimChunkSource> = {}): ClaimChunkSource {
  return {
    id: "claim-1",
    resumeExperienceId: "experience-1",
    statement: "Reduced settlement p99 latency by 40% using Go.",
    subject: "Go",
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
    ...overrides,
  };
}

function build(
  claim: ClaimChunkSource = buildClaim(),
  experience: ClaimChunkExperience = buildExperience(),
) {
  return buildClaimStatementChunk({
    pair: { claim, experience },
    normalizedSkillNames: SKILLS,
    now: NOW,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildClaimStatementChunk", () => {
  // Thirty claims off one role would otherwise all open with the same heading
  // and pull their vectors together, defeating the point of chunking them apart.
  test("the statement leads, the role follows", () => {
    const chunk = build();

    expect(chunk.content).toBe(
      "Reduced settlement p99 latency by 40% using Go.\n" +
        "Senior Backend Engineer at Acme (Jan 2022 – Mar 2024). Subject: Go.",
    );
    expect(chunk.chunkType).toBe(ChunkType.ClaimStatement);
    expect(chunk.sourceId).toBe("claim-1");
  });

  test("an undated role omits the parenthetical entirely", () => {
    const chunk = build(
      buildClaim(),
      buildExperience({ startedOn: null, endedOn: null }),
    );

    expect(chunk.content).toContain("Senior Backend Engineer at Acme. Subject:");
    expect(chunk.content).not.toContain("(");
  });

  test("an ongoing role reads Present and is dated to the injected now", () => {
    const chunk = build(
      buildClaim({ isCurrent: true }),
      buildExperience({ endedOn: null, isCurrent: true }),
    );

    expect(chunk.content).toContain("(Jan 2022 – Present)");
    expect(chunk.occurredAt).toEqual(NOW);
  });

  test("a finished role is dated by when the work stopped", () => {
    expect(build().occurredAt).toEqual(new Date("2024-03-01T00:00:00.000Z"));
  });

  // The Subject line is what makes the tag deterministic: the statement says
  // "Golang", and without the line the chunk would carry no language at all.
  test("the subject line tags the chunk when the prose uses an alias", () => {
    const chunk = build(
      buildClaim({
        statement: "Wrote Golang services.",
        subject: "Go",
      }),
    );

    expect(chunk.languages).toEqual(["go"]);
  });

  test("languages come only from skills the text actually names", () => {
    expect(build().languages).toEqual(["go"]);
  });

  // The known consequence of matching text rather than trusting the subject: a
  // scale claim's subject is something like "latency", which is not a language.
  test("a subject that is not a known skill tags nothing", () => {
    const chunk = build(
      buildClaim({
        statement: "Cut checkout latency by half.",
        subject: "latency",
      }),
    );

    expect(chunk.languages).toEqual([]);
  });

  test("an oversized statement is truncated to the chunk ceiling", () => {
    const chunk = build(buildClaim({ statement: "x".repeat(20_000) }));

    expect(chunk.content).toHaveLength(CHUNK_MAX_CHARACTERS);
  });
});
