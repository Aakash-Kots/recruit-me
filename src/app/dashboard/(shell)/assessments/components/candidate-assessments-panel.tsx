import { CheckCircle, Circle, PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { CANDIDATE_ASSESSMENTS_PAGE_META } from "@/lib/constants/assessments";
import {
  AssessmentKind,
  AssessmentListState,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxTabKind } from "@/lib/enums/list-box";
import { AppRoute } from "@/lib/enums/routes";
import { splitCandidateAssessments } from "@/lib/helpers/assessments/split-candidate-assessments";
import type { AssessmentCandidateSummary } from "@/lib/types/assessments";
import { requireUser } from "@/server/auth";
import { listCandidateAssessments } from "@/server/services/assessments/list-candidate-assessments";
import {
  AssessmentCard,
  AssessmentCardGrid,
} from "@/shared-components/assessment-card";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox, ListBoxTabs } from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentsPanelProps = {
  listState: AssessmentListState;
};

type CandidateAssessmentCardProps = {
  assessment: AssessmentCandidateSummary;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLOSED_TAB_HREF = `${AppRoute.Assessments}?state=${AssessmentListState.Closed}`;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The deadline keeps its time and zone, unlike the workspace's cards: it is the
// candidate's own clock to beat.
/** One of the candidate's assessments as a card: the brief, who sent it, its deadline, and where it stands. */
function CandidateAssessmentCard({ assessment }: CandidateAssessmentCardProps) {
  const deadline =
    assessment.status === AssessmentStatus.Ready && assessment.startBy !== null
      ? { label: "start by", value: assessment.startBy }
      : assessment.dueAt === null
        ? null
        : { label: "due", value: assessment.dueAt };

  return (
    <AssessmentCard
      href={`${AppRoute.Assessments}/${assessment.id}`}
      title={assessment.briefTitle}
      status={
        <AssessmentStatusLabel
          status={assessment.status}
          isOverdue={assessment.isOverdue}
          audience={DashboardAudience.Candidate}
        />
      }
    >
      <span className="truncate text-sm">{assessment.workspaceName}</span>
      {assessment.kind === AssessmentKind.Simulation &&
      assessment.timeLimitMinutes !== null ? (
        <span className="text-muted-foreground truncate text-xs">
          {ASSESSMENT_KIND_POLICIES[assessment.kind].label} ·{" "}
          {assessment.timeLimitMinutes} min
        </span>
      ) : null}
      {deadline === null ? null : (
        <span className="text-muted-foreground truncate font-mono text-xs">
          {deadline.label} <LocalDateTime value={deadline.value} />
        </span>
      )}
    </AssessmentCard>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Everything a candidate is allowed to know about their own assessments and
// nothing from the workspace side: no role candidate, no stage, no score.
/** The assessments you have been invited to as cards, one tab for open and one for closed. */
export async function CandidateAssessmentsPanel({
  listState,
}: CandidateAssessmentsPanelProps) {
  const user = await requireUser();
  const assessments = await listCandidateAssessments({ userId: user.id });
  const { open, closed } = splitCandidateAssessments(assessments);
  const isShowingClosed = listState === AssessmentListState.Closed;
  const visible = isShowingClosed ? closed : open;

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Assessments" meta={CANDIDATE_ASSESSMENTS_PAGE_META} />

      {assessments.length === 0 ? (
        <ListBox>
          <EmptyState
            icon={PaperPlaneTilt}
            title="No assessments yet"
            description="Invitations from businesses will appear here, with the brief and what you will be building."
            placement={EmptyStatePlacement.InBox}
          />
        </ListBox>
      ) : (
        <div className="flex flex-col gap-3">
          <ListBoxTabs
            items={[
              {
                kind: ListBoxTabKind.Link,
                label: "Open",
                count: open.length,
                href: AppRoute.Assessments,
                isActive: !isShowingClosed,
                icon: Circle,
              },
              {
                kind: ListBoxTabKind.Link,
                label: "Closed",
                count: closed.length,
                href: CLOSED_TAB_HREF,
                isActive: isShowingClosed,
                icon: CheckCircle,
              },
            ]}
          />

          {visible.length === 0 ? (
            <p className="border-border text-muted-foreground rounded-xl border border-dashed px-4 py-6 text-center text-sm">
              {isShowingClosed ? "No closed assessments" : "No open assessments"}
            </p>
          ) : (
            <AssessmentCardGrid>
              {visible.map((assessment) => (
                <CandidateAssessmentCard
                  key={assessment.id}
                  assessment={assessment}
                />
              ))}
            </AssessmentCardGrid>
          )}
        </div>
      )}
    </div>
  );
}
