import { describe, expect, test } from "vitest";
import { RoleLeadsSearchParam } from "@/lib/enums/roles";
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
    lang: params.get(RoleLeadsSearchParam.Lang) ?? undefined,
    query: params.get(RoleLeadsSearchParam.Query) ?? undefined,
    assessment: params.get(RoleLeadsSearchParam.Assessment) ?? undefined,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleLeadsSearchParams", () => {
  test("omits every empty param", () => {
    const state: RoleLeadsUrlState = {
      query: "",
      roleAssessmentId: null,
    };
    expect(buildRoleLeadsSearchParams(state)).toBe("");
  });

  test("sets lang, q and assessment when they are present", () => {
    const state: RoleLeadsUrlState = {
      query: "lang=go widget",
      roleAssessmentId: "ra_2",
    };
    expect(buildRoleLeadsSearchParams(state)).toBe(
      "lang=go&q=widget&assessment=ra_2",
    );
  });

  test("round trips: reading the raw params built from a state returns that same normalized state", () => {
    const original: RoleLeadsUrlState = {
      query: "lang=go widget",
      roleAssessmentId: "ra_2",
    };
    const built = buildRoleLeadsSearchParams(original);
    const roundTripped = readRoleLeadsUrlState(rawSearchParamsFrom(built));

    expect(roundTripped).toEqual(original);
  });
});
