import { describe, expect, test } from "vitest";
import { SearchIntentFacet } from "@/lib/enums/search-terminal";
import { applyIntentOverrides } from "@/lib/helpers/search/apply-intent-overrides";
import { parseSearchIntentDrops } from "@/lib/helpers/search/parse-search-intent-drops";
import type { SearchIntent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildIntent(overrides: Partial<SearchIntent> = {}): SearchIntent {
  return {
    semanticQuery: "distributed systems engineer",
    languages: ["Go", "Rust"],
    minYearsExperience: 8,
    locations: ["Remote (EU)"],
    claimsToVerify: ["shipped distributed systems"],
    softSignals: ["open source"],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("applyIntentOverrides", () => {
  test("no drops returns the intent untouched", () => {
    const intent = buildIntent();
    expect(applyIntentOverrides(intent, [])).toBe(intent);
  });

  test("a dropped language leaves the others in place", () => {
    const narrowed = applyIntentOverrides(buildIntent(), [
      { facet: SearchIntentFacet.Language, value: "Go" },
    ]);

    expect(narrowed.languages).toEqual(["Rust"]);
    expect(narrowed.locations).toEqual(["Remote (EU)"]);
  });

  // The parse canonicalises language names, so a drop written by an older
  // render must still match the value it was built from.
  test("facet values match without regard to case", () => {
    const narrowed = applyIntentOverrides(buildIntent(), [
      { facet: SearchIntentFacet.Language, value: "go" },
      { facet: SearchIntentFacet.Location, value: "REMOTE (EU)" },
    ]);

    expect(narrowed.languages).toEqual(["Rust"]);
    expect(narrowed.locations).toEqual([]);
  });

  test("dropping the years filter clears it whatever value the drop carried", () => {
    const narrowed = applyIntentOverrides(buildIntent(), [
      { facet: SearchIntentFacet.MinYears, value: "999" },
    ]);

    expect(narrowed.minYearsExperience).toBeNull();
  });

  test("the semantic query and unfilterable signals are never touched", () => {
    const intent = buildIntent();
    const narrowed = applyIntentOverrides(intent, [
      { facet: SearchIntentFacet.Language, value: "Go" },
    ]);

    expect(narrowed.semanticQuery).toBe(intent.semanticQuery);
    expect(narrowed.claimsToVerify).toEqual(intent.claimsToVerify);
    expect(narrowed.softSignals).toEqual(intent.softSignals);
  });

  test("drops survive a round trip through the URL parameter", () => {
    const drops = parseSearchIntentDrops([
      `${SearchIntentFacet.Language}:Go`,
      `${SearchIntentFacet.Location}:Remote (EU)`,
    ]);

    const narrowed = applyIntentOverrides(buildIntent(), drops);
    expect(narrowed.languages).toEqual(["Rust"]);
    expect(narrowed.locations).toEqual([]);
  });
});

describe("parseSearchIntentDrops", () => {
  test("nothing in the URL is no drops", () => {
    expect(parseSearchIntentDrops(undefined)).toEqual([]);
  });

  test("a single parameter is accepted alongside a repeated one", () => {
    expect(parseSearchIntentDrops(`${SearchIntentFacet.Language}:Go`)).toEqual([
      { facet: SearchIntentFacet.Language, value: "Go" },
    ]);
  });

  // A hand-edited URL should cost the filter it named, not the whole search.
  test("malformed entries are discarded, leaving the valid ones", () => {
    expect(
      parseSearchIntentDrops([
        "nonsense",
        `${SearchIntentFacet.Language}:Go`,
        "colour:blue",
        `${SearchIntentFacet.Language}:`,
      ]),
    ).toEqual([{ facet: SearchIntentFacet.Language, value: "Go" }]);
  });

  test("a value containing a colon keeps everything after the first one", () => {
    expect(
      parseSearchIntentDrops([`${SearchIntentFacet.Location}:remote: eu`]),
    ).toEqual([{ facet: SearchIntentFacet.Location, value: "remote: eu" }]);
  });
});
