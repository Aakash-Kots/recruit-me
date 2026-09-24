import { describe, expect, test } from "vitest";
import { RoleLeadSort, RoleLeadsView } from "@/lib/enums/roles";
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
    view: undefined,
    stage: undefined,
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
  test("all params undefined falls back to List, an empty query, and DaysInStage", () => {
    expect(readRoleLeadsUrlState(buildRawSearchParams())).toEqual({
      view: RoleLeadsView.List,
      query: "",
      sort: RoleLeadSort.DaysInStage,
    });
  });

  test("an unrecognized view falls back to List", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ view: "bogus" }));
    expect(state.view).toBe(RoleLeadsView.List);
  });

  test("an unrecognized sort falls back to DaysInStage", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ sort: "bogus" }));
    expect(state.sort).toBe(RoleLeadSort.DaysInStage);
  });

  test("stage, lang and query compose into one filter box string", () => {
    const state = readRoleLeadsUrlState(
      buildRawSearchParams({ stage: "a,b", lang: "go", query: "text" }),
    );
    expect(state.query).toBe("stage=a,b lang=go text");
  });

  test("a half-typed stage= is omitted from the composed query", () => {
    const state = readRoleLeadsUrlState(buildRawSearchParams({ stage: "", lang: "go" }));
    expect(state.query).toBe("lang=go");
  });
});
