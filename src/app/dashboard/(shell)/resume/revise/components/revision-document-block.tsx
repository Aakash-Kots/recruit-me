"use client";
import { type CSSProperties, type KeyboardEvent, useState } from "react";
import { RESUME_DOCUMENT_LAYOUT } from "@/lib/constants/resume-document";
import { RESUME_BLOCK_LABELS } from "@/lib/constants/resume-revision";
import {
  ResumeBlockKind,
  ResumeHighlightStatus,
} from "@/lib/enums/resume-revision";
import { cn } from "@/lib/helpers/common/cn";
import { toBlockTextRuns } from "@/lib/helpers/resume-revision/to-block-text-runs";
import type {
  ResumeBlockEdit,
  ResumeDocumentBlock,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";
import { Input } from "@/shadcn-components/input";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionDocumentBlockProps = {
  block: ResumeDocumentBlock;
  /** Already filtered to this block, span-scoped and block-scoped together. */
  highlights: ResumeSuggestionHighlight[];
  hoveredSuggestionId: string | null;
  focusedSuggestionId: string | null;
  isEditing: boolean;
  isEditable: boolean;
  style: CSSProperties;
  onSelectSuggestion: (suggestionId: string) => void;
  onHoverSuggestion: (suggestionId: string | null) => void;
  onBeginEdit: (blockId: string) => void;
  onCommitEdit: (edit: ResumeBlockEdit) => void;
  onCancelEdit: () => void;
};

type BlockEditorProps = {
  block: ResumeDocumentBlock;
  style: CSSProperties;
  onCommit: (edit: ResumeBlockEdit) => void;
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HIGHLIGHT_STATUS_CLASSES: Record<ResumeHighlightStatus, string> = {
  [ResumeHighlightStatus.Pending]: "bg-accent text-accent-foreground",
  [ResumeHighlightStatus.Applied]: "bg-primary/10 border-b border-primary",
  [ResumeHighlightStatus.Stale]: "bg-muted text-muted-foreground",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A run covered by several suggestions reads as pending while any still is. */
function toRunStatus(
  statuses: ResumeHighlightStatus[],
): ResumeHighlightStatus {
  if (statuses.includes(ResumeHighlightStatus.Pending)) {
    return ResumeHighlightStatus.Pending;
  }
  return statuses[0] ?? ResumeHighlightStatus.Applied;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Deliberately not contentEditable: a controlled contentEditable in React is a
// caret-jump and paste-sanitisation problem, and the draft must stay the truth.
/** The swapped-in field, styled to sit exactly where the static text was. */
function BlockEditor({ block, style, onCommit, onCancel }: BlockEditorProps) {
  const [value, setValue] = useState(block.text);
  const isMultiline = block.anchor.kind === ResumeBlockKind.ExperienceDescription;

  function commit() {
    onCommit({ anchor: block.anchor, text: value });
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      commit();
    }
  }

  const fieldStyle: CSSProperties = {
    ...style,
    lineHeight: RESUME_DOCUMENT_LAYOUT.lineHeight,
  };

  if (isMultiline) {
    return (
      <Textarea
        autoFocus
        value={value}
        rows={Math.max(2, value.split("\n").length)}
        style={fieldStyle}
        className="h-auto min-h-0 resize-none px-1 py-0"
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
      />
    );
  }

  return (
    <Input
      autoFocus
      value={value}
      style={fieldStyle}
      className="h-auto w-full px-1 py-0"
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={handleKeyDown}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/**
 * One addressable run of the resume: its highlighted spans, and the field it
 * swaps into when clicked. Marks are derived from the current text every render,
 * so a quote the reader has since edited softens to a whole-block band by itself.
 */
export function RevisionDocumentBlock({
  block,
  highlights,
  hoveredSuggestionId,
  focusedSuggestionId,
  isEditing,
  isEditable,
  style,
  onSelectSuggestion,
  onHoverSuggestion,
  onBeginEdit,
  onCommitEdit,
  onCancelEdit,
}: RevisionDocumentBlockProps) {
  if (isEditing) {
    return (
      <BlockEditor
        block={block}
        style={style}
        onCommit={onCommitEdit}
        onCancel={onCancelEdit}
      />
    );
  }

  // A blank field has no ink to click, so an added entry would be uneditable
  // without a stand-in the reader can aim at.
  if (block.text === "" && isEditable) {
    return (
      <button
        type="button"
        data-block-id={block.id}
        style={style}
        className="text-muted-foreground border-border cursor-pointer rounded-[2px] border border-dashed px-1 font-normal italic"
        onClick={() => onBeginEdit(block.id)}
      >
        Add {RESUME_BLOCK_LABELS[block.anchor.kind].toLowerCase()}
      </button>
    );
  }

  const statusById = new Map(
    highlights.map((highlight) => [highlight.suggestionId, highlight.status]),
  );
  const bandHighlights = highlights.filter(
    (highlight) => highlight.range === null,
  );
  const runs = toBlockTextRuns({ text: block.text, highlights });

  const isBandActive = bandHighlights.some(
    (highlight) =>
      highlight.suggestionId === hoveredSuggestionId ||
      highlight.suggestionId === focusedSuggestionId,
  );

  function handleBlockClick() {
    const band = bandHighlights[0];
    if (band !== undefined) {
      onSelectSuggestion(band.suggestionId);
      return;
    }
    if (isEditable) onBeginEdit(block.id);
  }

  function handleBlockKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    handleBlockClick();
  }

  // Marks are focusable buttons of their own, so the wrapper drops its button
  // role when it holds any: a role="button" must not contain focusable children.
  const hasRunMarks = runs.some((run) => run.suggestionIds.length > 0);
  const isInteractive = isEditable || bandHighlights.length > 0;
  const isKeyboardTarget = isInteractive && !hasRunMarks;

  return (
    <span
      data-block-id={block.id}
      data-suggestion-id={
        bandHighlights.length > 0
          ? bandHighlights.map((highlight) => highlight.suggestionId).join(" ")
          : undefined
      }
      role={isKeyboardTarget ? "button" : undefined}
      tabIndex={isKeyboardTarget ? 0 : undefined}
      style={style}
      className={cn(
        "rounded-[2px] transition-colors",
        isInteractive && "cursor-pointer",
        bandHighlights.length > 0 &&
          HIGHLIGHT_STATUS_CLASSES[
            toRunStatus(bandHighlights.map((highlight) => highlight.status))
          ],
        isBandActive && "ring-primary/50 ring-2",
      )}
      onClick={isInteractive ? handleBlockClick : undefined}
      onKeyDown={isKeyboardTarget ? handleBlockKeyDown : undefined}
    >
      {runs.map((run, index) => {
        if (run.suggestionIds.length === 0) return run.text;

        const isActive = run.suggestionIds.some(
          (suggestionId) =>
            suggestionId === hoveredSuggestionId ||
            suggestionId === focusedSuggestionId,
        );
        const [first] = run.suggestionIds;
        return (
          <button
            key={index}
            type="button"
            data-suggestion-id={run.suggestionIds.join(" ")}
            aria-describedby={first ? `comment-${first}` : undefined}
            className={cn(
              "cursor-pointer rounded-[2px] transition-colors",
              HIGHLIGHT_STATUS_CLASSES[
                toRunStatus(
                  run.suggestionIds.flatMap((suggestionId) => {
                    const status = statusById.get(suggestionId);
                    return status === undefined ? [] : [status];
                  }),
                )
              ],
              isActive && "ring-primary/50 ring-2",
            )}
            onMouseEnter={() => onHoverSuggestion(first ?? null)}
            onMouseLeave={() => onHoverSuggestion(null)}
            onClick={(event) => {
              event.stopPropagation();
              if (first) onSelectSuggestion(first);
            }}
          >
            {run.text}
          </button>
        );
      })}
    </span>
  );
}
