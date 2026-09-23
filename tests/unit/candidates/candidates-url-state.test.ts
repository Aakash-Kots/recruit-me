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
        pipeline: undefined,
        stage: undefined,
        query: undefined,
      }),
    ).toEqual({ scope: CandidateLeadScope.Active, query: "" });
  });

  test("falls back to the active scope for an unknown value", () => {
    expect(
      readCandidatesUrlState({
        scope: "archived",
        pipeline: undefined,
        stage: undefined,
        query: undefined,
      }).scope,
    ).toBe(CandidateLeadScope.Active);
  });

  test("folds the pipeline and stage params into the filter box query", () => {
    expect(
      readCandidatesUrlState({
        scope: CandidateLeadScope.All,
        pipeline: "backend,platform",
        stage: "take-home",
        query: "ada",
      }),
    ).toEqual({
      scope: CandidateLeadScope.All,
      query: "pipeline=backend,platform stage=take-home ada",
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
      query: "pipeline=backend stage=take-home,offer ada",
    };
    const params = new URLSearchParams(buildCandidatesSearchParams(urlState));
    expect(
      readCandidatesUrlState({
        scope: params.get("scope") ?? undefined,
        pipeline: params.get("pipeline") ?? undefined,
        stage: params.get("stage") ?? undefined,
        query: params.get("q") ?? undefined,
      }),
    ).toEqual(urlState);
  });
});
