import { describe, expect, test } from "vitest";
import {
  ResumeHighlightScope,
  ResumeHighlightStatus,
} from "@/lib/enums/resume-revision";
import { toBlockTextRuns } from "@/lib/helpers/resume-revision/to-block-text-runs";
import type { ResumeSuggestionHighlight } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function highlight(
  suggestionId: string,
  range: { start: number; end: number } | null,
): ResumeSuggestionHighlight {
  return {
    suggestionId,
    blockId: "experience-description#1",
    scope: range === null ? ResumeHighlightScope.Block : ResumeHighlightScope.Span,
    status: ResumeHighlightStatus.Pending,
    range,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toBlockTextRuns", () => {
  test("text with no ranged highlight is one unmarked run", () => {
    expect(
      toBlockTextRuns({ text: "Built things", highlights: [highlight("a", null)] }),
    ).toEqual([{ text: "Built things", suggestionIds: [] }]);
  });

  test("empty text produces no runs at all", () => {
    expect(toBlockTextRuns({ text: "", highlights: [] })).toEqual([]);
  });

  test("one range splits the text into before, mark, and after", () => {
    expect(
      toBlockTextRuns({
        text: "0123456789",
        highlights: [highlight("a", { start: 2, end: 5 })],
      }),
    ).toEqual([
      { text: "01", suggestionIds: [] },
      { text: "234", suggestionIds: ["a"] },
      { text: "56789", suggestionIds: [] },
    ]);
  });

  test("adjacent ranges stay separate runs", () => {
    expect(
      toBlockTextRuns({
        text: "0123456789",
        highlights: [
          highlight("a", { start: 0, end: 4 }),
          highlight("b", { start: 4, end: 8 }),
        ],
      }),
    ).toEqual([
      { text: "0123", suggestionIds: ["a"] },
      { text: "4567", suggestionIds: ["b"] },
      { text: "89", suggestionIds: [] },
    ]);
  });

  // Nested marks would be invalid; the overlap becomes one run carrying both ids.
  test("overlapping ranges share the run they both cover", () => {
    expect(
      toBlockTextRuns({
        text: "0123456789",
        highlights: [
          highlight("a", { start: 1, end: 6 }),
          highlight("b", { start: 4, end: 9 }),
        ],
      }),
    ).toEqual([
      { text: "0", suggestionIds: [] },
      { text: "123", suggestionIds: ["a"] },
      { text: "45", suggestionIds: ["a", "b"] },
      { text: "678", suggestionIds: ["b"] },
      { text: "9", suggestionIds: [] },
    ]);
  });

  test("a range nested inside another carries both ids", () => {
    expect(
      toBlockTextRuns({
        text: "0123456789",
        highlights: [
          highlight("a", { start: 0, end: 10 }),
          highlight("b", { start: 3, end: 5 }),
        ],
      }),
    ).toEqual([
      { text: "012", suggestionIds: ["a"] },
      { text: "34", suggestionIds: ["a", "b"] },
      { text: "56789", suggestionIds: ["a"] },
    ]);
  });

  test("a range beyond the text is clamped to what the block holds", () => {
    expect(
      toBlockTextRuns({
        text: "01234",
        highlights: [highlight("a", { start: 3, end: 99 })],
      }),
    ).toEqual([
      { text: "012", suggestionIds: [] },
      { text: "34", suggestionIds: ["a"] },
    ]);
  });

  test("a range that clamps to nothing marks no text", () => {
    expect(
      toBlockTextRuns({
        text: "01234",
        highlights: [highlight("a", { start: 9, end: 12 })],
      }),
    ).toEqual([{ text: "01234", suggestionIds: [] }]);
  });
});
