import { CheckCircle, Circle, PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import {
  AssessmentListState,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { AppRoute } from "@/lib/enums/routes";
import { splitCandidateAssessments } from "@/lib/helpers/assessments/split-candidate-assessments";
import type { AssessmentCandidateSummary } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { requireUser } from "@/server/auth";
import { listCandidateAssessments } from "@/server/services/assessments/list-candidate-assessments";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentsPanelProps = {
  listState: AssessmentListState;
};

type AssessmentRowProps = {
  assessment: AssessmentCandidateSummary;
};

type EmptyTabBodyProps = {
  listState: AssessmentListState;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLOSED_TAB_HREF = `${AppRoute.Assessments}?state=${AssessmentListState.Closed}`;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AssessmentRow({ assessment }: AssessmentRowProps) {
  return (
    <Link
      href={`${AppRoute.Assessments}/${assessment.id}`}
      className="focus-visible:ring-ring/50 block cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-inset"
    >
      <ListBoxRow isInteractive>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">
            {assessment.briefTitle}
          </span>
          <span className="text-muted-foreground truncate text-xs">
            {assessment.workspaceName}
            {assessment.dueAt === null ? null : (
              <span className="font-mono">
                {" · Due "}
                <LocalDateTime value={assessment.dueAt} />
              </span>
            )}
            {assessment.status === AssessmentStatus.Ready &&
            assessment.startBy !== null ? (
              <span className="font-mono">
                {" · Start by "}
                <LocalDateTime value={assessment.startBy} />
              </span>
            ) : null}
          </span>
        </div>
        <AssessmentStatusLabel
          status={assessment.status}
          isOverdue={assessment.isOverdue}
          audience={DashboardAudience.Candidate}
        />
      </ListBoxRow>
    </Link>
  );
}

function EmptyTabBody({ listState }: EmptyTabBodyProps) {
  return listState === AssessmentListState.Closed ? (
    <EmptyState
      icon={CheckCircle}
      title="No closed assessments"
      description="Assessments land here once they are completed, declined, expired, or cancelled."
      placement={EmptyStatePlacement.InBox}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={AppRoute.Assessments}>View open assessments</Link>
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Circle}
      title="No open assessments"
      description="Nothing is waiting on you right now. Your past assessments are under Closed."
      placement={EmptyStatePlacement.InBox}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={CLOSED_TAB_HREF}>View closed assessments</Link>
        </Button>
      }
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Everything a candidate is allowed to know about their own assessments and
// nothing from the workspace side: no role candidate, no stage, no score.
/** The assessments you have been invited to, one tab for open and one for closed. */
export async function CandidateAssessmentsPanel({
  listState,
}: CandidateAssessmentsPanelProps) {
  const user = await requireUser();
  const assessments = await listCandidateAssessments({ userId: user.id });
  const { open, closed } = splitCandidateAssessments(assessments);
  const visible = listState === AssessmentListState.Closed ? closed : open;

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Assessments"
        meta="When a business invites you to build a take-home, it shows up here."
      />

      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
          <ListBoxTabs
            items={[
              {
                kind: ListBoxTabKind.Link,
                label: "Open",
                count: open.length,
                href: AppRoute.Assessments,
                isActive: listState === AssessmentListState.Open,
                icon: Circle,
              },
              {
                kind: ListBoxTabKind.Link,
                label: "Closed",
                count: closed.length,
                href: CLOSED_TAB_HREF,
                isActive: listState === AssessmentListState.Closed,
                icon: CheckCircle,
              },
            ]}
          />
        </ListBoxHeader>

        {assessments.length === 0 ? (
          <EmptyState
            icon={PaperPlaneTilt}
            title="No assessments yet"
            description="Invitations from businesses will appear here, with the brief and what you will be building."
            placement={EmptyStatePlacement.InBox}
          />
        ) : visible.length === 0 ? (
          <EmptyTabBody listState={listState} />
        ) : (
          <ListBoxRows>
            {visible.map((assessment) => (
              <AssessmentRow key={assessment.id} assessment={assessment} />
            ))}
          </ListBoxRows>
        )}
      </ListBox>
    </div>
  );
}
