import { describe, expect, test } from "vitest";
import { readRoleCandidatesUrlState } from "@/lib/helpers/roles/read-role-candidates-url-state";
import type { RoleCandidatesRawSearchParams } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRawSearchParamsInput = Partial<RoleCandidatesRawSearchParams>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRawSearchParams(overrides: BuildRawSearchParamsInput = {}): RoleCandidatesRawSearchParams {
  return {
    lang: undefined,
    query: undefined,
    assessment: undefined,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRoleCandidatesUrlState", () => {
  test("all params undefined falls back to an empty query and no assessment", () => {
    expect(readRoleCandidatesUrlState(buildRawSearchParams())).toEqual({
      query: "",
      roleAssessmentId: null,
    });
  });

  test("an assessment param selects that assessment, and an empty one selects none", () => {
    expect(readRoleCandidatesUrlState(buildRawSearchParams({ assessment: "ra_2" })).roleAssessmentId).toBe("ra_2");
    expect(readRoleCandidatesUrlState(buildRawSearchParams({ assessment: "" })).roleAssessmentId).toBeNull();
  });

  test("lang and query compose into one filter box string", () => {
    const state = readRoleCandidatesUrlState(buildRawSearchParams({ lang: "go,rust", query: "text" }));
    expect(state.query).toBe("lang=go,rust text");
  });

  test("a half-typed lang= is omitted from the composed query", () => {
    const state = readRoleCandidatesUrlState(buildRawSearchParams({ lang: "", query: "text" }));
    expect(state.query).toBe("text");
  });
});
