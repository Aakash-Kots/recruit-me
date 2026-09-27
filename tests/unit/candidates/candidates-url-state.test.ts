import { describe, expect, test } from "vitest";
import { CandidateLeadScope } from "@/lib/enums/candidates";
import { buildCandidatesSearchParams } from "@/lib/helpers/candidates/build-candidates-search-params";
import { readCandidatesUrlState } from "@/lib/helpers/candidates/read-candidates-url-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readCandidatesUrlState", () => {
  test("defaults to the active scope and an empty query", () => {
    expect(
      readCandidatesUrlState({
        scope: undefined,
        role: undefined,
        status: undefined,
        query: undefined,
      }),
    ).toEqual({ scope: CandidateLeadScope.Active, query: "" });
  });

  test("falls back to the active scope for an unknown value", () => {
    expect(
      readCandidatesUrlState({
        scope: "archived",
        role: undefined,
        status: undefined,
        query: undefined,
      }).scope,
    ).toBe(CandidateLeadScope.Active);
  });

  test("folds the role and status params into the filter box query", () => {
    expect(
      readCandidatesUrlState({
        scope: CandidateLeadScope.All,
        role: "backend,platform",
        status: "hired",
        query: "ada",
      }),
    ).toEqual({
      scope: CandidateLeadScope.All,
      query: "role=backend,platform status=hired ada",
    });
  });
});

describe("buildCandidatesSearchParams", () => {
  test("leaves defaults out so the plain URL stays canonical", () => {
    expect(
      buildCandidatesSearchParams({ scope: CandidateLeadScope.Active, query: "" }),
    ).toBe("");
  });

  test("round-trips through readCandidatesUrlState", () => {
    const urlState = {
      scope: CandidateLeadScope.All,
      query: "role=backend status=hired,rejected ada",
    };
    const params = new URLSearchParams(buildCandidatesSearchParams(urlState));
    expect(
      readCandidatesUrlState({
        scope: params.get("scope") ?? undefined,
        role: params.get("role") ?? undefined,
        status: params.get("status") ?? undefined,
        query: params.get("q") ?? undefined,
      }),
    ).toEqual(urlState);
  });
});
