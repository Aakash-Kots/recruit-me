import { describe, expect, test } from "vitest";
import { toggleFilterQueryValue } from "@/lib/helpers/common/toggle-filter-query-value";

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

describe("toggleFilterQueryValue", () => {
  test("adds a normalized token when the value is absent", () => {
    expect(
      toggleFilterQueryValue({
        query: "",
        qualifierKeys: QUALIFIER_KEYS,
        key: PipelineFilterKey.Stage,
        value: "Intro call",
      }),
    ).toBe("stage=intro-call");
  });

  test("removes an existing value case- and space-insensitively", () => {
    expect(
      toggleFilterQueryValue({
        query: "stage=Take-home lang=go",
        qualifierKeys: QUALIFIER_KEYS,
        key: PipelineFilterKey.Stage,
        value: "take-home",
      }),
    ).toBe("lang=go");
  });

  test("keeps free text untouched while toggling a qualifier", () => {
    expect(
      toggleFilterQueryValue({
        query: "stage=call queue",
        qualifierKeys: QUALIFIER_KEYS,
        key: PipelineFilterKey.Stage,
        value: "call",
      }),
    ).toBe("queue");
  });

  test("removing the last value for a key drops the key entirely", () => {
    expect(
      toggleFilterQueryValue({
        query: "stage=call",
        qualifierKeys: QUALIFIER_KEYS,
        key: PipelineFilterKey.Stage,
        value: "call",
      }),
    ).toBe("");
  });
});
