import { describe, expect, test } from "vitest";
import { CLAIM_CHUNK_MAX_PER_PROFILE } from "@/lib/constants/chunks";
import { selectClaimsForChunking } from "@/lib/helpers/chunks/select-claims-for-chunking";
import type {
  ClaimChunkExperience,
  ClaimChunkSource,
} from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildExperience(
  overrides: Partial<ClaimChunkExperience> = {},
): ClaimChunkExperience {
  return {
    id: "experience-1",
    title: "Engineer",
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
    statement: "Wrote Go services.",
    subject: "Go",
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectClaimsForChunking", () => {
  // "Lists Go as a skill" is already carried by the resume summary chunk and by
  // profile_chunk.languages, so chunking it is retrieval volume for no signal.
  test("skills-section claims are dropped", () => {
    const selection = selectClaimsForChunking({
      claims: [buildClaim({ resumeExperienceId: null })],
      experiences: [buildExperience()],
    });

    expect(selection.selected).toEqual([]);
    expect(selection.cappedCount).toBe(0);
  });

  test("a claim whose role has gone is dropped", () => {
    const selection = selectClaimsForChunking({
      claims: [buildClaim({ resumeExperienceId: "experience-missing" })],
      experiences: [buildExperience()],
    });

    expect(selection.selected).toEqual([]);
  });

  test("current work outranks finished work", () => {
    const selection = selectClaimsForChunking({
      claims: [
        buildClaim({ id: "old" }),
        buildClaim({ id: "now", isCurrent: true, assertedUntil: null }),
      ],
      experiences: [buildExperience()],
    });

    expect(selection.selected.map((pair) => pair.claim.id)).toEqual([
      "now",
      "old",
    ]);
  });

  test("more recent work outranks older work", () => {
    const selection = selectClaimsForChunking({
      claims: [
        buildClaim({
          id: "older",
          assertedUntil: new Date("2020-01-01T00:00:00.000Z"),
        }),
        buildClaim({
          id: "newer",
          assertedUntil: new Date("2024-01-01T00:00:00.000Z"),
        }),
      ],
      experiences: [buildExperience()],
    });

    expect(selection.selected.map((pair) => pair.claim.id)).toEqual([
      "newer",
      "older",
    ]);
  });

  test("an undated claim sorts last rather than first", () => {
    const selection = selectClaimsForChunking({
      claims: [
        buildClaim({ id: "undated", assertedUntil: null }),
        buildClaim({ id: "dated" }),
      ],
      experiences: [buildExperience()],
    });

    expect(selection.selected.map((pair) => pair.claim.id)).toEqual([
      "dated",
      "undated",
    ]);
  });

  test("claims tied on recency fall back to display order then id", () => {
    const selection = selectClaimsForChunking({
      claims: [
        buildClaim({ id: "b", resumeExperienceId: "second" }),
        buildClaim({ id: "z", resumeExperienceId: "first" }),
        buildClaim({ id: "a", resumeExperienceId: "first" }),
      ],
      experiences: [
        buildExperience({ id: "first", displayOrder: 0 }),
        buildExperience({ id: "second", displayOrder: 1 }),
      ],
    });

    expect(selection.selected.map((pair) => pair.claim.id)).toEqual([
      "a",
      "z",
      "b",
    ]);
  });

  test("the cap truncates and reports what it turned away", () => {
    const overCap = CLAIM_CHUNK_MAX_PER_PROFILE + 5;
    const selection = selectClaimsForChunking({
      claims: Array.from({ length: overCap }, (_, index) =>
        buildClaim({ id: `claim-${String(index).padStart(3, "0")}` }),
      ),
      experiences: [buildExperience()],
    });

    expect(selection.selected).toHaveLength(CLAIM_CHUNK_MAX_PER_PROFILE);
    expect(selection.cappedCount).toBe(5);
  });

  // The cap keeps the same set every run, so an unchanged profile does not churn
  // chunks in and out of the index and re-embed them each time.
  test("selection is stable when the input order changes", () => {
    const claims = [
      buildClaim({ id: "c" }),
      buildClaim({ id: "a" }),
      buildClaim({ id: "b" }),
    ];
    const experiences = [buildExperience()];

    expect(
      selectClaimsForChunking({
        claims: [...claims].reverse(),
        experiences,
      }).selected.map((pair) => pair.claim.id),
    ).toEqual(
      selectClaimsForChunking({ claims, experiences }).selected.map(
        (pair) => pair.claim.id,
      ),
    );
  });
});
