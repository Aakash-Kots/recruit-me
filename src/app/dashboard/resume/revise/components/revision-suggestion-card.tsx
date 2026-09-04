"use client";
import type { VariantProps } from "class-variance-authority";
import { Check, PlusCircle } from "@phosphor-icons/react";
import { RESUME_SUGGESTION_SEVERITY_LABELS } from "@/lib/constants/resume-revision";
import { ResumeSuggestionSeverity } from "@/lib/enums/resume-revision";
import type { ResumeRevisionSuggestion } from "@/lib/types/resume-revision";
import { Badge, badgeVariants } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionSuggestionCardProps = {
  suggestion: ResumeRevisionSuggestion;
  isApplied: boolean;
  onApply: (suggestion: ResumeRevisionSuggestion) => void;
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

/** One improvement: what reads weakly, the fix, and a one-click drop-in. */
export function RevisionSuggestionCard({
  suggestion,
  isApplied,
  onApply,
}: RevisionSuggestionCardProps) {
  const canDropIn = suggestion.suggestedText !== null;

  return (
    <li className="border-border/60 flex flex-col gap-2 border-t pt-4">
      <Badge variant={SEVERITY_BADGE_VARIANTS[suggestion.severity]}>
        {RESUME_SUGGESTION_SEVERITY_LABELS[suggestion.severity]}
      </Badge>

      <p className="text-sm font-medium">{suggestion.issue}</p>
      <p className="text-muted-foreground text-sm">{suggestion.recommendation}</p>

      {suggestion.suggestedText !== null ? (
        <p className="bg-muted/50 rounded-md p-3 text-sm">
          {suggestion.suggestedText}
        </p>
      ) : null}

      {canDropIn ? (
        <Button
          type="button"
          variant={isApplied ? "outline" : "secondary"}
          size="sm"
          className="w-fit cursor-pointer"
          disabled={isApplied}
          onClick={() => onApply(suggestion)}
        >
          {isApplied ? <Check weight="bold" /> : <PlusCircle weight="fill" />}
          {isApplied ? "Applied" : "Apply suggestion"}
        </Button>
      ) : null}
    </li>
  );
}
