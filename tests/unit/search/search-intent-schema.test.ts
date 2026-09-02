import { describe, expect, test } from "vitest";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { searchIntentSchema, searchQuerySchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VALID_INTENT = {
  semanticQuery: "backend engineering on distributed systems",
  languages: ["Go"],
  minYearsExperience: null,
  locations: [],
  claimsToVerify: [],
  softSignals: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("searchIntentSchema", () => {
  test("an unstated experience minimum parses as null", () => {
    expect(searchIntentSchema.safeParse(VALID_INTENT).success).toBe(true);
  });

  // Nullable, never optional: strict JSON-schema output marks every property
  // required, so the model emits null and `.optional()` would reject it.
  test("an omitted key is rejected rather than treated as unstated", () => {
    const { minYearsExperience: _omitted, ...withoutYears } = VALID_INTENT;
    expect(searchIntentSchema.safeParse(withoutYears).success).toBe(false);
  });

  test("a query that named no filters parses with empty arrays", () => {
    const parsed = searchIntentSchema.safeParse({
      ...VALID_INTENT,
      languages: [],
    });
    expect(parsed.success).toBe(true);
  });

  test("a stated minimum is kept as a number", () => {
    const parsed = searchIntentSchema.safeParse({
      ...VALID_INTENT,
      minYearsExperience: 8,
    });
    expect(parsed.success && parsed.data.minYearsExperience).toBe(8);
  });

  test("a non-numeric experience minimum is rejected", () => {
    const parsed = searchIntentSchema.safeParse({
      ...VALID_INTENT,
      minYearsExperience: "8",
    });
    expect(parsed.success).toBe(false);
  });
});

describe("searchQuerySchema", () => {
  test("surrounding whitespace does not make a blank query valid", () => {
    expect(searchQuerySchema.safeParse({ query: "   " }).success).toBe(false);
  });

  // The cap is on spend: every accepted query is a paid model call.
  test("a query past the character cap is rejected", () => {
    const query = "a".repeat(SEARCH_QUERY_MAX_CHARACTERS + 1);
    expect(searchQuerySchema.safeParse({ query }).success).toBe(false);
  });

  test("a query at the cap is accepted", () => {
    const query = "a".repeat(SEARCH_QUERY_MAX_CHARACTERS);
    expect(searchQuerySchema.safeParse({ query }).success).toBe(true);
  });
});
