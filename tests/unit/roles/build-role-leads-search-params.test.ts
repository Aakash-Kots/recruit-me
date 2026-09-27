import { describe, expect, test } from "vitest";
import { RoleLeadSort, RoleLeadsSearchParam, RoleLeadsView } from "@/lib/enums/roles";
import { buildRoleLeadsSearchParams } from "@/lib/helpers/roles/build-role-leads-search-params";
import { readRoleLeadsUrlState } from "@/lib/helpers/roles/read-role-leads-url-state";
import type { RoleLeadsRawSearchParams, RoleLeadsUrlState } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors how the App Router hands a built search string back to the page as
// raw string-or-undefined params, so the round trip exercises both helpers.
function rawSearchParamsFrom(built: string): RoleLeadsRawSearchParams {
  const params = new URLSearchParams(built);
  return {
    view: params.get(RoleLeadsSearchParam.View) ?? undefined,
    stage: params.get(RoleLeadsSearchParam.Stage) ?? undefined,
    lang: params.get(RoleLeadsSearchParam.Lang) ?? undefined,
    query: params.get(RoleLeadsSearchParam.Query) ?? undefined,
    sort: params.get(RoleLeadsSearchParam.Sort) ?? undefined,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleLeadsSearchParams", () => {
  test("omits every param that is already the default", () => {
    const state: RoleLeadsUrlState = { view: RoleLeadsView.List, query: "", sort: RoleLeadSort.DaysInStage };
    expect(buildRoleLeadsSearchParams(state)).toBe("");
  });

  test("sets view, stage, lang, q and sort when they differ from the defaults", () => {
    const state: RoleLeadsUrlState = {
      view: RoleLeadsView.Board,
      query: "stage=screening lang=go widget",
      sort: RoleLeadSort.Name,
    };
    expect(buildRoleLeadsSearchParams(state)).toBe("view=board&stage=screening&lang=go&q=widget&sort=name");
  });

  test("round trips: reading the raw params built from a state returns that same normalized state", () => {
    const original: RoleLeadsUrlState = {
      view: RoleLeadsView.Board,
      query: "stage=screening lang=go widget",
      sort: RoleLeadSort.Name,
    };
    const built = buildRoleLeadsSearchParams(original);
    const roundTripped = readRoleLeadsUrlState(rawSearchParamsFrom(built));

    expect(roundTripped).toEqual(original);
  });
});
