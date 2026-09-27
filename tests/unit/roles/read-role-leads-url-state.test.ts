import { describe, expect, test } from "vitest";
import { readRoleLeadsUrlState } from "@/lib/helpers/roles/read-role-leads-url-state";
import type { RoleLeadsRawSearchParams } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRawSearchParamsInput = Partial<RoleLeadsRawSearchParams>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRawSearchParams(overrides: BuildRawSearchParamsInput = {}): RoleLeadsRawSearchParams {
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

describe("readRoleLeadsUrlState", () => {
  test("all params undefined falls back to an empty query and no assessment", () => {
    expect(readRoleLeadsUrlState(buildRawSearchParams())).toEqual({
      query: "",
      roleAssessmentId: null,
    });
  });

  test("an assessment param selects that assessment, and an empty one selects none", () => {
    expect(readRoleLeadsUrlState(buildRawSearchParams({ assessment: "ra_2" })).roleAssessmentId).toBe("ra_2");
    expect(readRoleLeadsUrlState(buildRawSearchParams({ assessment: "" })).roleAssessmentId).toBeNull();
  });

  test("lang and query compose into one filter box string", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ lang: "go,rust", query: "text" }));
    expect(state.query).toBe("lang=go,rust text");
  });

  test("a half-typed lang= is omitted from the composed query", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ lang: "", query: "text" }));
    expect(state.query).toBe("text");
  });
});
