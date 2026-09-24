import { SectionDisclosure } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/section-disclosure";
import { computeCriterionMeans } from "@/lib/helpers/assessments/compute-criterion-means";
import type { AssessmentHumanReviewBoard } from "@/lib/types/assessments";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";
import { ListBox } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReviewRubricTableProps = {
  board: AssessmentHumanReviewBoard;
};

type ReviewCommentsProps = {
  board: AssessmentHumanReviewBoard;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Grouped by criterion so two reviewers' reasons for the same score sit together.
function ReviewComments({ board }: ReviewCommentsProps) {
  const groups = board.criteria
    .map((criterion) => ({
      criterion,
      comments: board.reviewers.flatMap((reviewer) =>
        reviewer.scores
          .filter(
            (score) =>
              score.criterionId === criterion.id && score.comment !== null,
          )
          .map((score) => ({
            reviewerUserId: reviewer.reviewerUserId,
            reviewerName: reviewer.reviewerName,
            comment: score.comment,
          })),
      ),
    }))
    .filter((group) => group.comments.length > 0);
  const commentCount = groups.reduce(
    (sum, group) => sum + group.comments.length,
    0,
  );
  if (commentCount === 0) return null;

  return (
    <SectionDisclosure label={`Comments (${commentCount})`}>
      {groups.map((group) => (
        <div key={group.criterion.id} className="flex flex-col gap-1.5">
          <h3 className="text-muted-foreground text-xs">
            {group.criterion.title}
          </h3>
          <ul className="flex flex-col gap-1">
            {group.comments.map((entry) => (
              <li key={entry.reviewerUserId} className="text-sm text-pretty">
                <span className="font-medium">{entry.reviewerName}</span>
                <span className="text-muted-foreground">
                  {" "}
                  — {entry.comment}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SectionDisclosure>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One column per reviewer rather than one averaged number: two reviewers
// disagreeing is information a mean would erase. Only complete sheets are weighted.
/** Every reviewer's scores against the rubric, with each criterion's mean and the weighted totals. */
export function ReviewRubricTable({ board }: ReviewRubricTableProps) {
  const means = computeCriterionMeans(board);

  return (
    <div className="flex flex-col gap-3">
      <ListBox>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Criterion</TableHead>
              <TableHead className="text-right">Weight</TableHead>
              <TableHead className="text-right">Mean</TableHead>
              {board.reviewers.map((reviewer) => (
                <TableHead
                  key={reviewer.reviewerUserId}
                  className="max-w-32 truncate pr-4 text-right"
                >
                  {reviewer.reviewerName}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {board.criteria.map((criterion, index) => {
              const mean = means[index]?.mean ?? null;
              return (
                <TableRow key={criterion.id}>
                  <TableCell className="pl-4">{criterion.title}</TableCell>
                  <TableCell className="text-muted-foreground text-right font-mono tabular-nums">
                    {Math.round(criterion.weightShare * 100)}%
                  </TableCell>
                  <TableCell className="text-right font-mono font-medium tabular-nums">
                    {mean === null ? "—" : mean.toFixed(1)}
                  </TableCell>
                  {board.reviewers.map((reviewer) => {
                    const score = reviewer.scores.find(
                      (entry) => entry.criterionId === criterion.id,
                    );
                    return (
                      <TableCell
                        key={reviewer.reviewerUserId}
                        className="text-muted-foreground pr-4 text-right font-mono tabular-nums"
                      >
                        {score === undefined ? "—" : score.score}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="pl-4 font-medium">Weighted</TableCell>
              <TableCell />
              <TableCell className="text-right font-mono font-semibold tabular-nums">
                {board.overallWeightedMean === null
                  ? "—"
                  : board.overallWeightedMean.toFixed(2)}
              </TableCell>
              {board.reviewers.map((reviewer) => (
                <TableCell
                  key={reviewer.reviewerUserId}
                  className="text-muted-foreground pr-4 text-right font-mono tabular-nums"
                >
                  {reviewer.weightedScore === null
                    ? "Partial"
                    : reviewer.weightedScore.toFixed(2)}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        </Table>
      </ListBox>
      <ReviewComments board={board} />
    </div>
  );
}
