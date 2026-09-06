import type {
  AssessmentHumanReviewBoard,
  AssessmentHumanReviewSummary as ReviewerSummary,
  RubricCriterionView,
} from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HumanReviewSummaryProps = {
  board: AssessmentHumanReviewBoard;
};

type ReviewerSheetProps = {
  reviewer: ReviewerSummary;
  criteria: readonly RubricCriterionView[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ReviewerSheet({ reviewer, criteria }: ReviewerSheetProps) {
  const scoreByCriterionId = new Map(
    reviewer.scores.map((score) => [score.criterionId, score]),
  );

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{reviewer.reviewerName}</span>
        {reviewer.weightedScore === null ? (
          <Badge variant="outline" className="text-muted-foreground">
            Partial
          </Badge>
        ) : (
          <span className="font-mono text-sm">
            {reviewer.weightedScore.toFixed(2)}
          </span>
        )}
      </div>

      <dl className="flex flex-col gap-0.5">
        {criteria.map((criterion) => {
          const score = scoreByCriterionId.get(criterion.id);
          return (
            <div
              key={criterion.id}
              className="text-muted-foreground flex flex-col gap-0.5"
            >
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-sm">{criterion.title}</dt>
                <dd className="font-mono text-sm">
                  {score === undefined ? "—" : score.score}
                </dd>
              </div>
              {score?.comment == null ? null : (
                <p className="text-xs">{score.comment}</p>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Every sheet is shown separately and only the complete ones are averaged: two
// reviewers disagreeing is information a single number would erase.
/** What each reviewer scored, and the mean over the sheets that are complete. */
export function HumanReviewSummary({ board }: HumanReviewSummaryProps) {
  if (board.reviewers.length === 0) {
    return <p className="text-muted-foreground text-sm">Nobody has scored yet</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">Weighted mean</span>
        <span className="font-mono text-2xl">
          {board.overallWeightedMean === null
            ? "—"
            : board.overallWeightedMean.toFixed(2)}
        </span>
      </div>

      {board.reviewers.map((reviewer) => (
        <ReviewerSheet
          key={reviewer.reviewerUserId}
          reviewer={reviewer}
          criteria={board.criteria}
        />
      ))}
    </div>
  );
}
