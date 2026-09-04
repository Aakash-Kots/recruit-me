"use client";
import { PencilSimple } from "@phosphor-icons/react";
import { RevisionSuggestionCard } from "@/app/dashboard/resume/revise/components/revision-suggestion-card";
import type {
  ResumeRevisionAnalysis,
  ResumeRevisionSuggestion,
} from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionSuggestionListProps = {
  analysis: ResumeRevisionAnalysis;
  appliedSuggestionIds: string[];
  onApplySuggestion: (suggestion: ResumeRevisionSuggestion) => void;
  onEdit: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The analysis read-out: an overall take, then each grounded improvement. */
export function RevisionSuggestionList({
  analysis,
  appliedSuggestionIds,
  onApplySuggestion,
  onEdit,
}: RevisionSuggestionListProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">What to improve</CardTitle>
        <CardDescription>{analysis.overallAssessment}</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {analysis.suggestions.length > 0 ? (
          <ul className="flex flex-col gap-4">
            {analysis.suggestions.map((suggestion) => (
              <RevisionSuggestionCard
                key={suggestion.id}
                suggestion={suggestion}
                isApplied={appliedSuggestionIds.includes(suggestion.id)}
                onApply={onApplySuggestion}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            Nothing stood out to change — your resume already reads well.
          </p>
        )}

        <Button type="button" className="w-fit cursor-pointer" onClick={onEdit}>
          <PencilSimple weight="fill" />
          Edit my profile
        </Button>
      </CardContent>
    </Card>
  );
}
