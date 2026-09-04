"use client";
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import type { VariantProps } from "class-variance-authority";
import { ArrowCounterClockwise, PlusCircle } from "@phosphor-icons/react";
import {
  RESUME_BLOCK_LABELS,
  RESUME_SUGGESTION_SEVERITY_LABELS,
} from "@/lib/constants/resume-revision";
import { AppRoute } from "@/lib/enums/routes";
import {
  ResumeHighlightStatus,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { cn } from "@/lib/helpers/common/cn";
import type {
  ResumeRevisionSuggestion,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";
import { Badge, badgeVariants } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionCommentCardProps = {
  suggestion: ResumeRevisionSuggestion;
  highlight: ResumeSuggestionHighlight;
  isFocused: boolean;
  isHovered: boolean;
  /** True while this comment's own block is open in the in-place editor. */
  isEditingBlock: boolean;
  isEditable: boolean;
  onFocus: (suggestionId: string) => void;
  onHover: (suggestionId: string | null) => void;
  onApply: (suggestion: ResumeRevisionSuggestion) => void;
  onUndo: (suggestionId: string) => void;
};

/** Derived from the primitive so the two cannot drift apart. */
type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEVERITY_BADGE_VARIANTS: Record<ResumeSuggestionSeverity, BadgeVariant> = {
  [ResumeSuggestionSeverity.High]: "destructive",
  [ResumeSuggestionSeverity.Medium]: "default",
  [ResumeSuggestionSeverity.Low]: "secondary",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One comment in the margin: what reads weakly, the fix, and a one-click drop-in. */
export function RevisionCommentCard({
  suggestion,
  highlight,
  isFocused,
  isHovered,
  isEditingBlock,
  isEditable,
  onFocus,
  onHover,
  onApply,
  onUndo,
}: RevisionCommentCardProps) {
  const isApplied = highlight.status === ResumeHighlightStatus.Applied;
  const isStale = highlight.status === ResumeHighlightStatus.Stale;
  const label =
    suggestion.anchor === null
      ? "Overall"
      : RESUME_BLOCK_LABELS[suggestion.anchor.kind];

  const issueRef = useRef<HTMLParagraphElement>(null);
  const recommendationRef = useRef<HTMLParagraphElement>(null);
  const suggestedTextRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);

  // The clamp is applied by the browser, not React, so whether the text actually
  // overflows can only be read back from the layout engine once it has painted.
  useLayoutEffect(() => {
    const clamped = [
      issueRef.current,
      recommendationRef.current,
      suggestedTextRef.current,
    ].filter((element): element is HTMLParagraphElement => element !== null);
    if (clamped.length === 0) return;

    const sync = () =>
      setCanExpand(
        clamped.some((element) => element.scrollHeight > element.clientHeight),
      );

    sync();
    const observer = new ResizeObserver(sync);
    clamped.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [
    isExpanded,
    suggestion.issue,
    suggestion.recommendation,
    suggestion.suggestedText,
  ]);

  return (
    <div
      id={`comment-${suggestion.id}`}
      data-comment-id={suggestion.id}
      className={cn(
        "bg-card flex cursor-pointer flex-col gap-2 rounded-md border p-3 shadow-sm transition-shadow",
        (isFocused || isHovered) && "ring-primary/50 ring-2",
        isStale && "opacity-60",
      )}
      onMouseEnter={() => onHover(suggestion.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onFocus(suggestion.id)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs font-medium">{label}</span>
        <Badge variant={SEVERITY_BADGE_VARIANTS[suggestion.severity]}>
          {RESUME_SUGGESTION_SEVERITY_LABELS[suggestion.severity]}
        </Badge>
      </div>

      <p
        ref={issueRef}
        className={cn("text-sm font-medium", !isExpanded && "line-clamp-2")}
      >
        {suggestion.issue}
      </p>
      <p
        ref={recommendationRef}
        className={cn(
          "text-muted-foreground text-sm",
          !isExpanded && "line-clamp-2",
        )}
      >
        {suggestion.recommendation}
      </p>

      {suggestion.suggestedText !== null ? (
        <p
          ref={suggestedTextRef}
          className={cn(
            "bg-muted/50 rounded-md p-2 text-sm",
            !isExpanded && "line-clamp-2",
          )}
        >
          {suggestion.suggestedText}
        </p>
      ) : null}

      {canExpand || isExpanded ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto w-fit cursor-pointer p-0 text-xs"
          onClick={(event) => {
            event.stopPropagation();
            setIsExpanded((expanded) => !expanded);
          }}
        >
          {isExpanded ? "Show less" : "Show more"}
        </Button>
      ) : null}

      {isStale ? (
        <p className="text-muted-foreground text-xs">
          This part is no longer in your resume.
        </p>
      ) : null}

      {!isStale && suggestion.anchor !== null && !isEditable ? (
        <Button
          asChild
          variant="outline"
          size="sm"
          className="w-fit cursor-pointer"
        >
          <Link href={AppRoute.Dashboard}>Edit profile</Link>
        </Button>
      ) : null}

      {!isStale && isEditable && suggestion.suggestedText !== null ? (
        <Button
          type="button"
          variant={isApplied ? "outline" : "secondary"}
          size="sm"
          className="w-fit cursor-pointer"
          onClick={(event) => {
            event.stopPropagation();
            if (isApplied) {
              onUndo(suggestion.id);
              return;
            }
            onApply(suggestion);
          }}
        >
          {isApplied ? (
            <ArrowCounterClockwise weight="bold" />
          ) : (
            <PlusCircle weight="fill" />
          )}
          {isApplied ? "Undo" : isEditingBlock ? "Insert" : "Apply suggestion"}
        </Button>
      ) : null}
    </div>
  );
}
