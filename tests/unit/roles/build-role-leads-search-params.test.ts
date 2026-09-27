import { describe, expect, test } from "vitest";
import { RoleCandidatesTab, RoleLeadSort, RoleLeadsSearchParam } from "@/lib/enums/roles";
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
    status: params.get(RoleLeadsSearchParam.Status) ?? undefined,
    lang: params.get(RoleLeadsSearchParam.Lang) ?? undefined,
    query: params.get(RoleLeadsSearchParam.Query) ?? undefined,
    sort: params.get(RoleLeadsSearchParam.Sort) ?? undefined,
    brief: params.get(RoleLeadsSearchParam.Brief) ?? undefined,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleLeadsSearchParams", () => {
  test("omits every param that is already the default", () => {
    const state: RoleLeadsUrlState = {
      tab: RoleCandidatesTab.Active,
      query: "",
      sort: RoleLeadSort.Added,
      briefId: null,
    };
    expect(buildRoleLeadsSearchParams(state)).toBe("");
  });

  test("sets status, lang, q, sort and brief when they differ from the defaults", () => {
    const state: RoleLeadsUrlState = {
      tab: RoleCandidatesTab.Rejected,
      query: "lang=go widget",
      sort: RoleLeadSort.Name,
      briefId: "brief_2",
    };
    expect(buildRoleLeadsSearchParams(state)).toBe(
      "status=rejected&lang=go&q=widget&sort=name&brief=brief_2",
    );
  });

  test("round trips: reading the raw params built from a state returns that same normalized state", () => {
    const original: RoleLeadsUrlState = {
      tab: RoleCandidatesTab.All,
      query: "lang=go widget",
      sort: RoleLeadSort.Name,
      briefId: "brief_2",
    };
    const built = buildRoleLeadsSearchParams(original);
    const roundTripped = readRoleLeadsUrlState(rawSearchParamsFrom(built));

    expect(roundTripped).toEqual(original);
  });
});
