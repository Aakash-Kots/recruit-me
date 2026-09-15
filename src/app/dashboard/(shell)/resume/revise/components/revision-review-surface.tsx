"use client";
import { useMemo, useRef, useState } from "react";
import { useCommentMeasurements } from "@/hooks/use-comment-measurements";
import { RevisionCommentGutter } from "@/app/dashboard/(shell)/resume/revise/components/revision-comment-gutter";
import { RevisionDocument } from "@/app/dashboard/(shell)/resume/revise/components/revision-document";
import { resolveSuggestionHighlights } from "@/lib/helpers/resume-revision/resolve-suggestion-highlights";
import { toResumeDocumentBlocks } from "@/lib/helpers/resume-revision/to-resume-document-blocks";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeAppliedSuggestion,
  ResumeBlockEdit,
  ResumeDocumentBlock,
  ResumeRevisionAnalysis,
  ResumeRevisionHeader,
  ResumeRevisionSuggestion,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionReviewSurfaceProps = {
  draft: ResumeRevisionDraft;
  header: ResumeRevisionHeader;
  /** Null before the first analysis: the document alone is still worth reading. */
  analysis: ResumeRevisionAnalysis | null;
  appliedSuggestions: ResumeAppliedSuggestion[];
  onApplySuggestion: (suggestion: ResumeRevisionSuggestion) => void;
  onUndoSuggestion: (suggestionId: string) => void;
  onEditBlock: (edit: ResumeBlockEdit) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Group highlights by the block they mark, so each block reads its own. */
function toHighlightsByBlockId(
  highlights: ResumeSuggestionHighlight[],
): Map<string, ResumeSuggestionHighlight[]> {
  return highlights.reduce((grouped, highlight) => {
    if (highlight.blockId === null) return grouped;
    const existing = grouped.get(highlight.blockId) ?? [];
    return new Map(grouped).set(highlight.blockId, [...existing, highlight]);
  }, new Map<string, ResumeSuggestionHighlight[]>());
}

/**
 * A key that changes whenever the ink moves. Block text, not a counter, because
 * an edit of the same length can still re-wrap the lines the cards point at.
 */
function toLayoutRevision(
  blocks: ResumeDocumentBlock[],
  highlights: ResumeSuggestionHighlight[],
  editingBlockId: string | null,
): string {
  return [
    editingBlockId ?? "",
    ...blocks.map((block) => `${block.id}:${block.text}`),
    ...highlights.map(
      (highlight) =>
        `${highlight.suggestionId}:${highlight.blockId}:${highlight.range?.start}-${highlight.range?.end}`,
    ),
  ].join("|");
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/**
 * The review screen: the resume on the left, its comments in the margin. Pointer
 * state lives here rather than in the reducer — what is hovered or focused is
 * not part of the flow's persisted state machine.
 */
export function RevisionReviewSurface({
  draft,
  header,
  analysis,
  appliedSuggestions,
  onApplySuggestion,
  onUndoSuggestion,
  onEditBlock,
}: RevisionReviewSurfaceProps) {
  const documentRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLOListElement>(null);

  const [hoveredSuggestionId, setHoveredSuggestionId] = useState<string | null>(
    null,
  );
  const [focusedSuggestionId, setFocusedSuggestionId] = useState<string | null>(
    null,
  );
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);

  const suggestions = useMemo(() => analysis?.suggestions ?? [], [analysis]);

  const blocks = useMemo(
    () => toResumeDocumentBlocks({ draft, header }),
    [draft, header],
  );

  const highlights = useMemo(
    () =>
      resolveSuggestionHighlights({ blocks, suggestions, appliedSuggestions }),
    [blocks, suggestions, appliedSuggestions],
  );

  const blocksById = useMemo(
    () => new Map(blocks.map((block) => [block.id, block])),
    [blocks],
  );
  const highlightsById = useMemo(
    () =>
      new Map(highlights.map((highlight) => [highlight.suggestionId, highlight])),
    [highlights],
  );
  const highlightsByBlockId = useMemo(
    () => toHighlightsByBlockId(highlights),
    [highlights],
  );

  const measurements = useCommentMeasurements({
    documentRef,
    gutterRef,
    layoutRevision: toLayoutRevision(blocks, highlights, editingBlockId),
  });

  // Event handlers, not effects: focusing a comment is the user's click, and
  // scrolling its counterpart into view is that click's outcome, not a reaction
  // to state. Each side scrolls to the other, which is the whole link on mobile.
  const handleSelectFromDocument = (suggestionId: string) => {
    setFocusedSuggestionId(suggestionId);
    gutterRef.current
      ?.querySelector(`[data-comment-id="${suggestionId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleSelectFromGutter = (suggestionId: string) => {
    setFocusedSuggestionId(suggestionId);
    documentRef.current
      ?.querySelector(`[data-suggestion-id~="${suggestionId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleCommitEdit = (edit: ResumeBlockEdit) => {
    setEditingBlockId(null);
    onEditBlock(edit);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div ref={documentRef} className="max-w-3xl">
        <RevisionDocument
          draft={draft}
          surface={{
            blocksById,
            highlightsByBlockId,
            hoveredSuggestionId,
            focusedSuggestionId,
            editingBlockId,
            onSelectSuggestion: handleSelectFromDocument,
            onHoverSuggestion: setHoveredSuggestionId,
            onBeginEdit: setEditingBlockId,
            onCommitEdit: handleCommitEdit,
            onCancelEdit: () => setEditingBlockId(null),
          }}
        />
      </div>

      <RevisionCommentGutter
        gutterRef={gutterRef}
        suggestions={suggestions}
        highlightsById={highlightsById}
        measurements={measurements}
        hoveredSuggestionId={hoveredSuggestionId}
        focusedSuggestionId={focusedSuggestionId}
        editingBlockId={editingBlockId}
        onFocus={handleSelectFromGutter}
        onHover={setHoveredSuggestionId}
        onApply={onApplySuggestion}
        onUndo={onUndoSuggestion}
      />
    </div>
  );
}
