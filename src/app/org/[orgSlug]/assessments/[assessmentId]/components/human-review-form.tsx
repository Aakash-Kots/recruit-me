"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveAssessmentHumanReview } from "@/app/org/[orgSlug]/actions";
import {
  ASSESSMENT_HUMAN_REVIEW_COMMENT_MAX_CHARACTERS,
  ASSESSMENT_HUMAN_REVIEW_SCORES,
} from "@/lib/constants/assessments";
import type {
  AssessmentHumanReviewBoard,
  RubricCriterionView,
} from "@/lib/types/assessments";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HumanReviewFormProps = {
  organizationId: string;
  assessmentId: string;
  board: AssessmentHumanReviewBoard;
};

type CriterionSheetEntry = {
  score: number | null;
  comment: string;
};

type CriterionSheetProps = {
  criterion: RubricCriterionView;
  entry: CriterionSheetEntry;
  isBusy: boolean;
  onChange: (entry: CriterionSheetEntry) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSeededSheet(
  board: AssessmentHumanReviewBoard,
): Record<string, CriterionSheetEntry> {
  const ownByCriterionId = new Map(
    board.ownScores.map((score) => [score.criterionId, score]),
  );

  return Object.fromEntries(
    board.criteria.map((criterion) => {
      const own = ownByCriterionId.get(criterion.id);
      return [
        criterion.id,
        { score: own?.score ?? null, comment: own?.comment ?? "" },
      ];
    }),
  );
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The scores are bare numbers: the criterion's own description is the anchor the
// company wrote, and inventing "Poor"/"Excellent" labels would be a second rubric.
function CriterionSheet({
  criterion,
  entry,
  isBusy,
  onChange,
}: CriterionSheetProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={`review-score-${criterion.id}`}>
          {criterion.title}
        </Label>
        <span className="text-muted-foreground font-mono text-xs">
          {Math.round(criterion.weightShare * 100)}%
        </span>
      </div>
      <p className="text-muted-foreground text-xs text-pretty">
        {criterion.description}
      </p>

      <Select
        value={entry.score === null ? "" : String(entry.score)}
        disabled={isBusy}
        onValueChange={(value) => onChange({ ...entry, score: Number(value) })}
      >
        <SelectTrigger
          id={`review-score-${criterion.id}`}
          className="cursor-pointer"
        >
          <SelectValue placeholder="Not scored" />
        </SelectTrigger>
        <SelectContent>
          {ASSESSMENT_HUMAN_REVIEW_SCORES.map((score) => (
            <SelectItem
              key={score}
              value={String(score)}
              className="cursor-pointer"
            >
              {score}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Textarea
        value={entry.comment}
        maxLength={ASSESSMENT_HUMAN_REVIEW_COMMENT_MAX_CHARACTERS}
        placeholder="What in the code led you to that score"
        aria-label={`Notes on ${criterion.title}`}
        disabled={isBusy}
        onChange={(event) => onChange({ ...entry, comment: event.target.value })}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The whole sheet is saved at once rather than per criterion: a half-saved sheet
// counts as a partial score set, which is exactly what blocks completion.
/** One reviewer scoring the rubric the assessment was issued at. */
export function HumanReviewForm({
  organizationId,
  assessmentId,
  board,
}: HumanReviewFormProps) {
  const router = useRouter();
  const [sheet, setSheet] = useState(() => toSeededSheet(board));
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setErrorMessage(null);

    const result = await saveAssessmentHumanReview({
      organizationId,
      assessmentId,
      scores: board.criteria.map((criterion) => {
        const entry = sheet[criterion.id];
        return {
          criterionId: criterion.id,
          score: entry?.score ?? null,
          comment:
            entry === undefined || entry.comment.trim() === ""
              ? null
              : entry.comment,
        };
      }),
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    router.refresh();
  }

  if (board.criteria.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        This brief has no rubric criteria to score
      </p>
    );
  }

  return (
    <form className="flex max-w-2xl flex-col gap-4" onSubmit={handleSubmit}>
      {board.criteria.map((criterion) => (
        <CriterionSheet
          key={criterion.id}
          criterion={criterion}
          entry={sheet[criterion.id] ?? { score: null, comment: "" }}
          isBusy={isBusy}
          onChange={(entry) =>
            setSheet((current) => ({ ...current, [criterion.id]: entry }))
          }
        />
      ))}

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Button
        type="submit"
        size="sm"
        disabled={isBusy}
        className="w-fit cursor-pointer"
      >
        {isBusy ? "Saving…" : "Save scores"}
      </Button>
    </form>
  );
}
