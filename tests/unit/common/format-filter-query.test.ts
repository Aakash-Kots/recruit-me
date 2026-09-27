import { describe, expect, test } from "vitest";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";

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

describe("formatFilterQuery", () => {
  test("emits qualifiers in qualifierKeys order, regardless of object insertion order", () => {
    const parsed: ParsedFilterQuery<RoleFilterKey> = {
      qualifiers: { [RoleFilterKey.Lang]: ["go"], [RoleFilterKey.Stage]: ["screening"] },
      text: "",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=screening lang=go");
  });

  test("comma-joins multiple values for one key", () => {
    const parsed: ParsedFilterQuery<RoleFilterKey> = {
      qualifiers: { [RoleFilterKey.Stage]: ["screening", "offer"] },
      text: "",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=screening,offer");
  });

  test("omits a key whose value array is empty", () => {
    const parsed: ParsedFilterQuery<RoleFilterKey> = {
      qualifiers: { [RoleFilterKey.Stage]: ["screening"], [RoleFilterKey.Lang]: [] },
      text: "",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=screening");
  });

  test("trims the free text and places it after every qualifier", () => {
    const parsed: ParsedFilterQuery<RoleFilterKey> = {
      qualifiers: { [RoleFilterKey.Stage]: ["screening"] },
      text: "  queue  ",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=screening queue");
  });

  test("an entirely empty parsed query formats to an empty string", () => {
    const parsed: ParsedFilterQuery<RoleFilterKey> = { qualifiers: {}, text: "" };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("");
  });

  test("round trips with parseFilterQuery back to a normalized query", () => {
    const query = "lang=go stage=screening,offer queue";
    const parsed = parseFilterQuery({ query, qualifierKeys: QUALIFIER_KEYS });
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe(
      "stage=screening,offer lang=go queue",
    );
  });
});
