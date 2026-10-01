import { describe, expect, test } from "vitest";
import { readRoleCandidatesUrlState } from "@/lib/helpers/roles/read-role-candidates-url-state";
import type { RoleCandidatesRawSearchParams } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRawSearchParamsInput = Partial<RoleCandidatesRawSearchParams>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRawSearchParams(
  overrides: BuildRawSearchParamsInput = {},
): RoleCandidatesRawSearchParams {
  return {
    lang: undefined,
    query: undefined,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRoleCandidatesUrlState", () => {
  test("all params undefined falls back to an empty query", () => {
    expect(readRoleCandidatesUrlState(buildRawSearchParams())).toEqual({
      query: "",
    });
  });

  test("lang and query compose into one filter box string", () => {
    const state = readRoleCandidatesUrlState(
      buildRawSearchParams({ lang: "go,rust", query: "text" }),
    );
    expect(state.query).toBe("lang=go,rust text");
  });

  test("a half-typed lang= is omitted from the composed query", () => {
    const state = readRoleCandidatesUrlState(
      buildRawSearchParams({ lang: "", query: "text" }),
    );
    expect(state.query).toBe("text");
  });
});
