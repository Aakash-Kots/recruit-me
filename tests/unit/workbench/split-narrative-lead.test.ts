import { describe, expect, test } from "vitest";
import { splitNarrativeLead } from "@/lib/helpers/workbench/split-narrative-lead";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitNarrativeLead", () => {
  test("a narrative with no blank line is all lead", () => {
    expect(splitNarrativeLead("  Explored first.\nThen built.  ")).toEqual({
      lead: "Explored first.\nThen built.",
      rest: null,
    });
  });

  test("splits at the first blank line, even one holding spaces", () => {
    expect(
      splitNarrativeLead("Explored first.\n  \nBuilt next.\n\nShipped last."),
    ).toEqual({
      lead: "Explored first.",
      rest: "Built next.\n\nShipped last.",
    });
  });

  test("a trailing blank line leaves no rest", () => {
    expect(splitNarrativeLead("Explored first.\n\n   ")).toEqual({
      lead: "Explored first.",
      rest: null,
    });
  });
});
