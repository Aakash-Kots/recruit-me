import { describe, expect, test } from "vitest";
import { SearchIntentFacet } from "@/lib/enums/search-terminal";
import { toIntentFacets } from "@/lib/helpers/eval/to-intent-facets";
import type { SearchIntent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALL_FACETS = [
  SearchIntentFacet.Language,
  SearchIntentFacet.Location,
  SearchIntentFacet.MinYears,
] as const;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildIntent(overrides: Partial<SearchIntent> = {}): SearchIntent {
  return {
    semanticQuery: "a query",
    languages: [],
    locations: [],
    minYearsExperience: null,
    claimsToVerify: [],
    softSignals: [],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toIntentFacets", () => {
  test("an intent with no filters produces no facets", () => {
    expect(toIntentFacets(buildIntent(), ALL_FACETS)).toEqual([]);
  });

  test("each facet is scoped by its own name", () => {
    const facets = toIntentFacets(
      buildIntent({
        languages: ["go"],
        locations: ["Berlin"],
        minYearsExperience: 5,
      }),
      ALL_FACETS,
    );
    expect(facets).toEqual(["language:go", "location:berlin", "min_years:5"]);
  });

  // The whole reason the applied and parsed F1 are separate numbers: passing only
  // the facets retrieval derives a clause from measures retrieval, while passing
  // all of them measures the model's reading.
  test("restricting the facets drops the others entirely", () => {
    const intent = buildIntent({
      languages: ["go"],
      locations: ["Berlin"],
      minYearsExperience: 5,
    });
    expect(toIntentFacets(intent, [SearchIntentFacet.Language])).toEqual([
      "language:go",
    ]);
  });

  // A location that happens to equal a language name must not count as a match,
  // which is why these are one flat set of scoped strings rather than three
  // parallel comparisons.
  test("the same value under two facets does not collide", () => {
    const facets = toIntentFacets(
      buildIntent({ languages: ["remote"], locations: ["remote"] }),
      ALL_FACETS,
    );
    expect(new Set(facets).size).toBe(2);
  });

  test("locations are compared case-insensitively", () => {
    expect(
      toIntentFacets(buildIntent({ locations: ["Remote"] }), ALL_FACETS),
    ).toEqual(toIntentFacets(buildIntent({ locations: ["remote"] }), ALL_FACETS));
  });

  test("surrounding whitespace on a location is ignored", () => {
    expect(
      toIntentFacets(buildIntent({ locations: ["  Berlin "] }), ALL_FACETS),
    ).toEqual(["location:berlin"]);
  });

  // A query that named no minimum and one that asked for zero years are
  // different readings, and folding them together would score a parser right for
  // having been wrong.
  test("an unset minimum is absent rather than zero", () => {
    expect(
      toIntentFacets(buildIntent({ minYearsExperience: null }), ALL_FACETS),
    ).toEqual([]);
    expect(
      toIntentFacets(buildIntent({ minYearsExperience: 0 }), ALL_FACETS),
    ).toEqual(["min_years:0"]);
  });

  test("languages are emitted verbatim, since normalization happens upstream", () => {
    expect(
      toIntentFacets(buildIntent({ languages: ["cpp"] }), ALL_FACETS),
    ).toEqual(["language:cpp"]);
  });
});
