import { describe, expect, test } from "vitest";
import { RoleCandidatesSearchParam } from "@/lib/enums/roles";
import { buildRoleCandidatesSearchParams } from "@/lib/helpers/roles/build-role-candidates-search-params";
import { readRoleCandidatesUrlState } from "@/lib/helpers/roles/read-role-candidates-url-state";
import type { RoleCandidatesRawSearchParams, RoleCandidatesUrlState } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors how the App Router hands a built search string back to the page as
// raw string-or-undefined params, so the round trip exercises both helpers.
function rawSearchParamsFrom(built: string): RoleCandidatesRawSearchParams {
  const params = new URLSearchParams(built);
  return {
    lang: params.get(RoleCandidatesSearchParam.Lang) ?? undefined,
    query: params.get(RoleCandidatesSearchParam.Query) ?? undefined,
    assessment: params.get(RoleCandidatesSearchParam.Assessment) ?? undefined,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleCandidatesSearchParams", () => {
  test("omits every empty param", () => {
    const state: RoleCandidatesUrlState = {
      query: "",
      roleAssessmentId: null,
    };
    expect(buildRoleCandidatesSearchParams(state)).toBe("");
  });

  test("sets lang, q and assessment when they are present", () => {
    const state: RoleCandidatesUrlState = {
      query: "lang=go widget",
      roleAssessmentId: "ra_2",
    };
    expect(buildRoleCandidatesSearchParams(state)).toBe(
      "lang=go&q=widget&assessment=ra_2",
    );
  });

  test("round trips: reading the raw params built from a state returns that same normalized state", () => {
    const original: RoleCandidatesUrlState = {
      query: "lang=go widget",
      roleAssessmentId: "ra_2",
    };
    const built = buildRoleCandidatesSearchParams(original);
    const roundTripped = readRoleCandidatesUrlState(rawSearchParamsFrom(built));

    expect(roundTripped).toEqual(original);
  });
});
