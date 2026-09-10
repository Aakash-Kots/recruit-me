"use client";
import { type CSSProperties, type RefObject, useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { RevisionCommentCard } from "@/app/dashboard/(shell)/resume/revise/components/revision-comment-card";
import { RevisionCommentConnector } from "@/app/dashboard/(shell)/resume/revise/components/revision-comment-connector";
import {
  RESUME_COMMENT_STACK_GAP,
  RESUME_EDITABLE_BLOCK_KINDS,
  RESUME_REVISION_PHASE_TRANSITION_SECONDS,
} from "@/lib/constants/resume-revision";
import { stackCommentOffsets } from "@/lib/helpers/resume-revision/stack-comment-offsets";
import type {
  ResumeCommentMeasurement,
  ResumeRevisionSuggestion,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionCommentGutterProps = {
  gutterRef: RefObject<HTMLOListElement | null>;
  suggestions: ResumeRevisionSuggestion[];
  highlightsById: Map<string, ResumeSuggestionHighlight>;
  measurements: ResumeCommentMeasurement[];
  hoveredSuggestionId: string | null;
  focusedSuggestionId: string | null;
  editingBlockId: string | null;
  onFocus: (suggestionId: string) => void;
  onHover: (suggestionId: string | null) => void;
  onApply: (suggestion: ResumeRevisionSuggestion) => void;
  onUndo: (suggestionId: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/**
 * The margin: every comment placed beside the text it points at, pushed apart
 * only as far as it takes to stop two cards overlapping.
 */
export function RevisionCommentGutter({
  gutterRef,
  suggestions,
  highlightsById,
  measurements,
  hoveredSuggestionId,
  focusedSuggestionId,
  editingBlockId,
  onFocus,
  onHover,
  onApply,
  onUndo,
}: RevisionCommentGutterProps) {
  const prefersReducedMotion = useReducedMotion();

  const placements = useMemo(
    () =>
      new Map(
        stackCommentOffsets({
          measurements,
          focusedSuggestionId,
          gap: RESUME_COMMENT_STACK_GAP,
        }).map((placement) => [placement.suggestionId, placement.top]),
      ),
    [measurements, focusedSuggestionId],
  );

  const gutterHeight = measurements.reduce((tallest, measurement) => {
    const top = placements.get(measurement.suggestionId) ?? 0;
    return Math.max(tallest, top + measurement.height);
  }, 0);

  const focusedMeasurement = measurements.find(
    (measurement) => measurement.suggestionId === focusedSuggestionId,
  );
  const focusedTop =
    focusedSuggestionId === null ? undefined : placements.get(focusedSuggestionId);

  // Below lg there is no margin to sit in, so the cards fall back to a plain
  // list under the document and the measured offsets simply go unused.
  return (
    <ol
      ref={gutterRef}
      className="relative flex list-none flex-col gap-3 lg:block lg:h-[var(--gutter-height)]"
      style={{ "--gutter-height": `${gutterHeight}px` } as CSSProperties}
    >
      {focusedMeasurement?.anchorTop != null && focusedTop !== undefined ? (
        <RevisionCommentConnector
          anchorTop={focusedMeasurement.anchorTop}
          cardTop={focusedTop}
        />
      ) : null}

      {suggestions.map((suggestion) => {
        const highlight = highlightsById.get(suggestion.id);
        if (highlight === undefined) return null;

        return (
          <motion.li
            key={suggestion.id}
            layout={!prefersReducedMotion}
            transition={{
              duration: prefersReducedMotion
                ? 0
                : RESUME_REVISION_PHASE_TRANSITION_SECONDS,
              ease: "easeOut",
            }}
            className="lg:absolute lg:inset-x-0 lg:top-[var(--comment-top)]"
            style={
              {
                "--comment-top": `${placements.get(suggestion.id) ?? 0}px`,
              } as CSSProperties
            }
          >
            <RevisionCommentCard
              suggestion={suggestion}
              highlight={highlight}
              isFocused={focusedSuggestionId === suggestion.id}
              isHovered={hoveredSuggestionId === suggestion.id}
              isEditingBlock={
                highlight.blockId !== null && editingBlockId === highlight.blockId
              }
              isEditable={
                suggestion.anchor !== null &&
                RESUME_EDITABLE_BLOCK_KINDS.includes(suggestion.anchor.kind)
              }
              onFocus={onFocus}
              onHover={onHover}
              onApply={onApply}
              onUndo={onUndo}
            />
          </motion.li>
        );
      })}
    </ol>
  );
}
