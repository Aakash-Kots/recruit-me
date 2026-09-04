"use client";

import { type RefObject, useLayoutEffect, useState } from "react";
import type { ResumeCommentMeasurement } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseCommentMeasurementsInput = {
  documentRef: RefObject<HTMLElement | null>;
  gutterRef: RefObject<HTMLElement | null>;
  /** Changes whenever the draft or the highlight set moves the document's ink. */
  layoutRevision: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Find the first mark carrying a suggestion id; a run may carry several. */
function findMark(
  marks: Element[],
  suggestionId: string,
): Element | undefined {
  return marks.find((mark) =>
    mark.getAttribute("data-suggestion-id")?.split(" ").includes(suggestionId),
  );
}

/** Read each rendered card's height and the offset of the mark it points at. */
function readMeasurements(
  documentElement: HTMLElement,
  gutterElement: HTMLElement,
): ResumeCommentMeasurement[] {
  const documentTop = documentElement.getBoundingClientRect().top;
  const marks = [...documentElement.querySelectorAll("[data-suggestion-id]")];

  return [...gutterElement.querySelectorAll("[data-comment-id]")].flatMap(
    (card) => {
      const suggestionId = card.getAttribute("data-comment-id");
      if (suggestionId === null) return [];
      const mark = findMark(marks, suggestionId);
      return [
        {
          suggestionId,
          anchorTop:
            mark === undefined
              ? null
              : mark.getBoundingClientRect().top - documentTop,
          height: card.getBoundingClientRect().height,
        },
      ];
    },
  );
}

/** Compare two readings so an identical re-measure cannot re-render the gutter. */
function isSameMeasurements(
  left: ResumeCommentMeasurement[],
  right: ResumeCommentMeasurement[],
): boolean {
  return (
    left.length === right.length &&
    left.every((measurement, index) => {
      const other = right[index];
      return (
        other !== undefined &&
        other.suggestionId === measurement.suggestionId &&
        other.anchorTop === measurement.anchorTop &&
        other.height === measurement.height
      );
    })
  );
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/**
 * Measure where each comment's mark sits and how tall its card is. DOM geometry
 * is not derivable from props — it is produced by font metrics and line breaking
 * React knows nothing about, so it is read from the layout engine through an
 * observer rather than mirrored from state.
 */
export function useCommentMeasurements({
  documentRef,
  gutterRef,
  layoutRevision,
}: UseCommentMeasurementsInput): ResumeCommentMeasurement[] {
  const [measurements, setMeasurements] = useState<ResumeCommentMeasurement[]>(
    [],
  );

  // Layout, not passive: cards must be placed before the first paint or every
  // analysis would visibly drop them at the top and then jump them into place.
  useLayoutEffect(() => {
    const documentElement = documentRef.current;
    const gutterElement = gutterRef.current;
    if (documentElement === null || gutterElement === null) return;

    const sync = () =>
      setMeasurements((current) => {
        const next = readMeasurements(documentElement, gutterElement);
        return isSameMeasurements(current, next) ? current : next;
      });

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(documentElement);
    observer.observe(gutterElement);
    return () => observer.disconnect();
  }, [documentRef, gutterRef, layoutRevision]);

  return measurements;
}
