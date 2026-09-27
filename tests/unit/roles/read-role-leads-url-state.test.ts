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
    brief: undefined,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRoleLeadsUrlState", () => {
  test("all params undefined falls back to an empty query and no brief", () => {
    expect(readRoleLeadsUrlState(buildRawSearchParams())).toEqual({
      query: "",
      briefId: null,
    });
  });

  test("a brief param selects that brief, and an empty one selects none", () => {
    expect(readRoleLeadsUrlState(buildRawSearchParams({ brief: "brief_2" })).briefId).toBe("brief_2");
    expect(readRoleLeadsUrlState(buildRawSearchParams({ brief: "" })).briefId).toBeNull();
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
