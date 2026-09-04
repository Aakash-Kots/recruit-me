import type {
  ResumeCommentMeasurement,
  ResumeCommentPlacement,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StackCommentOffsetsInput = {
  measurements: ResumeCommentMeasurement[];
  /** The card snapped to its own anchor, with the rest pushed away from it. */
  focusedSuggestionId: string | null;
  gap: number;
};

type PositionedComment = {
  suggestionId: string;
  anchorTop: number;
  height: number;
  top: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Order cards down the page, breaking ties by id so the result is stable. */
function toSortedComments(
  measurements: ResumeCommentMeasurement[],
): PositionedComment[] {
  return measurements
    .map((measurement) => ({
      suggestionId: measurement.suggestionId,
      anchorTop: measurement.anchorTop ?? 0,
      height: measurement.height,
      top: measurement.anchorTop ?? 0,
    }))
    .sort(
      (left, right) =>
        left.anchorTop - right.anchorTop ||
        left.suggestionId.localeCompare(right.suggestionId),
    );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Lay comment cards beside their marks without letting any two overlap. Cards
 * sit at their anchor where there is room and are pushed down where there is
 * not; focusing one pins it to its own anchor and pushes its neighbours away.
 */
export function stackCommentOffsets(
  input: StackCommentOffsetsInput,
): ResumeCommentPlacement[] {
  const comments = toSortedComments(input.measurements);

  const stacked = comments.reduce<PositionedComment[]>((placed, comment) => {
    const previous = placed.at(-1);
    const floor =
      previous === undefined ? 0 : previous.top + previous.height + input.gap;
    return [...placed, { ...comment, top: Math.max(comment.anchorTop, floor) }];
  }, []);

  const focusedIndex = stacked.findIndex(
    (comment) => comment.suggestionId === input.focusedSuggestionId,
  );
  if (focusedIndex === -1) {
    return stacked.map(({ suggestionId, top }) => ({ suggestionId, top }));
  }

  const pinned = stacked.map((comment, index) =>
    index === focusedIndex ? { ...comment, top: comment.anchorTop } : comment,
  );

  // Below the focused card, push down; above it, push up and clamp at the top
  // edge, so the focused card reaches its anchor from whichever side has slack.
  const settled = pinned.reduce<PositionedComment[]>((placed, comment, index) => {
    if (index <= focusedIndex) return [...placed, comment];
    const previous = placed.at(-1);
    const floor =
      previous === undefined ? 0 : previous.top + previous.height + input.gap;
    return [...placed, { ...comment, top: Math.max(comment.top, floor) }];
  }, []);

  const lifted = settled.reduceRight<PositionedComment[]>(
    (placed, comment, index) => {
      if (index >= focusedIndex) return [comment, ...placed];
      const next = placed[0];
      const ceiling =
        next === undefined ? comment.top : next.top - input.gap - comment.height;
      return [
        { ...comment, top: Math.max(0, Math.min(comment.top, ceiling)) },
        ...placed,
      ];
    },
    [],
  );

  return lifted.map(({ suggestionId, top }) => ({ suggestionId, top }));
}
