import type {
  ResumeBlockTextRun,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToBlockTextRunsInput = {
  text: string;
  /** Highlights already filtered to this block; only ranged ones mark text. */
  highlights: ResumeSuggestionHighlight[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split a block into runs at every highlight boundary, so overlapping
 * suggestions produce one shared run carrying both ids rather than nested marks.
 */
export function toBlockTextRuns(
  input: ToBlockTextRunsInput,
): ResumeBlockTextRun[] {
  const ranges = input.highlights.flatMap((highlight) => {
    if (highlight.range === null) return [];
    const start = Math.max(0, Math.min(highlight.range.start, input.text.length));
    const end = Math.max(start, Math.min(highlight.range.end, input.text.length));
    if (start === end) return [];
    return [{ suggestionId: highlight.suggestionId, start, end }];
  });

  if (ranges.length === 0) {
    return input.text === "" ? [] : [{ text: input.text, suggestionIds: [] }];
  }

  const boundaries = [
    ...new Set([
      0,
      input.text.length,
      ...ranges.flatMap((range) => [range.start, range.end]),
    ]),
  ].sort((left, right) => left - right);

  return boundaries.slice(0, -1).flatMap((start, index) => {
    const end = boundaries[index + 1];
    if (end === undefined || end <= start) return [];
    return [
      {
        text: input.text.slice(start, end),
        suggestionIds: ranges
          .filter((range) => range.start <= start && range.end >= end)
          .map((range) => range.suggestionId),
      },
    ];
  });
}
