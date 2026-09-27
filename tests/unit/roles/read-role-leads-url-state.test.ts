import { describe, expect, test } from "vitest";
import { RoleCandidatesTab, RoleLeadSort } from "@/lib/enums/roles";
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
    status: undefined,
    lang: undefined,
    query: undefined,
    sort: undefined,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRoleLeadsUrlState", () => {
  test("all params undefined falls back to Active, an empty query, and Added", () => {
    expect(readRoleLeadsUrlState(buildRawSearchParams())).toEqual({
      tab: RoleCandidatesTab.Active,
      query: "",
      sort: RoleLeadSort.Added,
    });
  });

  test("a known status selects its decision tab", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ status: "hired" }));
    expect(state.tab).toBe(RoleCandidatesTab.Hired);
  });

  test("an unrecognized status falls back to Active", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ status: "bogus" }));
    expect(state.tab).toBe(RoleCandidatesTab.Active);
  });

  test("an unrecognized sort falls back to Added", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ sort: "bogus" }));
    expect(state.sort).toBe(RoleLeadSort.Added);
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
