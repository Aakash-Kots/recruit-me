import { describe, expect, test } from "vitest";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum RoleFilterKey {
  Stage = "stage",
  Lang = "lang",
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const QUALIFIER_KEYS = [RoleFilterKey.Stage, RoleFilterKey.Lang];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseFilterQuery", () => {
  test("splits comma lists into qualifier values and keeps bare words as text", () => {
    expect(
      parseFilterQuery({
        query: "stage=screening,offer lang=go queue",
        qualifierKeys: QUALIFIER_KEYS,
      }),
    ).toEqual({
      qualifiers: {
        [RoleFilterKey.Stage]: ["screening", "offer"],
        [RoleFilterKey.Lang]: ["go"],
      },
      text: "queue",
    });
  });

  test("free text alone yields no qualifiers and collapses whitespace", () => {
    expect(
      parseFilterQuery({ query: "  ada   lovelace ", qualifierKeys: QUALIFIER_KEYS }),
    ).toEqual({ qualifiers: {}, text: "ada lovelace" });
  });

  test("an unknown key stays in the free text", () => {
    expect(
      parseFilterQuery({ query: "loc=berlin stage=screening", qualifierKeys: QUALIFIER_KEYS }),
    ).toEqual({
      qualifiers: { [RoleFilterKey.Stage]: ["screening"] },
      text: "loc=berlin",
    });
  });

  test("a token starting with = is free text, not a qualifier", () => {
    expect(
      parseFilterQuery({ query: "=go", qualifierKeys: QUALIFIER_KEYS }),
    ).toEqual({ qualifiers: {}, text: "=go" });
  });

  test("repeated keys merge their values without duplicates", () => {
    expect(
      parseFilterQuery({
        query: "lang=go stage=screening lang=rust,go",
        qualifierKeys: QUALIFIER_KEYS,
      }),
    ).toEqual({
      qualifiers: {
        [RoleFilterKey.Lang]: ["go", "rust"],
        [RoleFilterKey.Stage]: ["screening"],
      },
      text: "",
    });
  });

  test("empty values are dropped and a half-typed qualifier is ignored", () => {
    expect(
      parseFilterQuery({ query: "lang=,go,, stage=", qualifierKeys: QUALIFIER_KEYS }),
    ).toEqual({
      qualifiers: { [RoleFilterKey.Lang]: ["go"] },
      text: "",
    });
  });

  test("an empty query parses to nothing", () => {
    expect(parseFilterQuery({ query: "", qualifierKeys: QUALIFIER_KEYS })).toEqual({
      qualifiers: {},
      text: "",
    });
  });
});
