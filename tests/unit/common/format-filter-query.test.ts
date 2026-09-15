import { describe, expect, test } from "vitest";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum PipelineFilterKey {
  Stage = "stage",
  Lang = "lang",
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const QUALIFIER_KEYS = [PipelineFilterKey.Stage, PipelineFilterKey.Lang];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatFilterQuery", () => {
  test("emits qualifiers in qualifierKeys order, regardless of object insertion order", () => {
    const parsed: ParsedFilterQuery<PipelineFilterKey> = {
      qualifiers: { [PipelineFilterKey.Lang]: ["go"], [PipelineFilterKey.Stage]: ["call"] },
      text: "",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=call lang=go");
  });

  test("comma-joins multiple values for one key", () => {
    const parsed: ParsedFilterQuery<PipelineFilterKey> = {
      qualifiers: { [PipelineFilterKey.Stage]: ["call", "offer"] },
      text: "",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=call,offer");
  });

  test("omits a key whose value array is empty", () => {
    const parsed: ParsedFilterQuery<PipelineFilterKey> = {
      qualifiers: { [PipelineFilterKey.Stage]: ["call"], [PipelineFilterKey.Lang]: [] },
      text: "",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=call");
  });

  test("trims the free text and places it after every qualifier", () => {
    const parsed: ParsedFilterQuery<PipelineFilterKey> = {
      qualifiers: { [PipelineFilterKey.Stage]: ["call"] },
      text: "  queue  ",
    };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("stage=call queue");
  });

  test("an entirely empty parsed query formats to an empty string", () => {
    const parsed: ParsedFilterQuery<PipelineFilterKey> = { qualifiers: {}, text: "" };
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe("");
  });

  test("round trips with parseFilterQuery back to a normalized query", () => {
    const query = "lang=go stage=call,offer queue";
    const parsed = parseFilterQuery({ query, qualifierKeys: QUALIFIER_KEYS });
    expect(formatFilterQuery({ parsed, qualifierKeys: QUALIFIER_KEYS })).toBe(
      "stage=call,offer lang=go queue",
    );
  });
});
