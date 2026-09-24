import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { SectionSheetButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { CompleteAssessmentForm } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/complete-assessment-form";
import { HumanReviewForm } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/human-review-form";
import { ReviewRubricTable } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/review-rubric-table";
import {
  ASSESSMENT_HUMAN_REVIEW_MAX_SCORE,
  ASSESSMENT_LIVE_STATUSES,
} from "@/lib/constants/assessments";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  AssessmentBusinessDetail,
  AssessmentHumanReviewBoard,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentReviewCardProps = {
  status: AssessmentStatus;
  board: AssessmentHumanReviewBoard;
};

type AssessmentReviewDetailProps = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  board: AssessmentHumanReviewBoard;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeReview(board: AssessmentHumanReviewBoard): string {
  if (board.reviewers.length === 0) return "Nobody has scored this yet.";
  const completeCount = board.reviewers.filter(
    (reviewer) => reviewer.isComplete,
  ).length;
  if (board.overallWeightedMean === null) {
    return `${pluralize(board.reviewers.length, "partial sheet")} so far; no weighted score until one covers every criterion.`;
  }
  return `${board.overallWeightedMean.toFixed(2)} of ${ASSESSMENT_HUMAN_REVIEW_MAX_SCORE} weighted, across ${pluralize(completeCount, "complete sheet")}.`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The overview card for review: where scoring stands, with a way straight into scoring while it is open. */
export function AssessmentReviewCard({
  status,
  board,
}: AssessmentReviewCardProps) {
  if (ASSESSMENT_LIVE_STATUSES.includes(status)) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.Review}
        pill={{ tone: StatusTone.Gray, label: "After submission" }}
        note="Scoring opens once they submit."
      />
    );
  }

  const isOpen = status === AssessmentStatus.Submitted;

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.Review}
      answer={describeReview(board)}
      pill={
        isOpen
          ? { tone: StatusTone.Amber, label: "Needs scoring" }
          : { tone: StatusTone.Purple, label: "Complete" }
      }
      action={
        isOpen ? (
          <SectionSheetButton section={AssessmentDetailSection.Review}>
            Score this candidate
          </SectionSheetButton>
        ) : undefined
      }
    />
  );
}

// Scoring stops at completion, so the forms are gone once the decision is made
// and only the sheets that produced it remain.
/** The review sheet: every sheet against the rubric, then scoring and completing while it is open. */
export function AssessmentReviewDetail({
  organizationId,
  detail,
  board,
}: AssessmentReviewDetailProps) {
  const isOpen = detail.status === AssessmentStatus.Submitted;

  return (
    <>
      <AssessmentDetailBlock title="Scores so far">
        {board.reviewers.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nobody has scored this yet.
          </p>
        ) : (
          <ReviewRubricTable board={board} />
        )}
      </AssessmentDetailBlock>
      {isOpen ? (
        <>
          <AssessmentDetailBlock title="Your scores">
            <HumanReviewForm
              organizationId={organizationId}
              assessmentId={detail.id}
              board={board}
            />
          </AssessmentDetailBlock>
          <AssessmentDetailBlock title="Complete">
            <CompleteAssessmentForm
              organizationId={organizationId}
              assessmentId={detail.id}
              stages={detail.stages}
              hasCompleteScoreSet={board.hasCompleteScoreSet}
            />
          </AssessmentDetailBlock>
        </>
      ) : null}
    </>
  );
}
