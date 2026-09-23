import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { AssessmentList } from "@/app/org/[orgSlug]/assessments/components/assessment-list";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every assessment the workspace has issued, or how to issue the first. */
export async function AssessmentsPanel({ orgSlug }: AssessmentsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const assessments = await listOrganizationAssessments({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  if (assessments.length === 0) {
    return (
      <ListBox>
        <EmptyState
          icon={PaperPlaneTilt}
          title="No assessments yet"
          description="Issue a brief to a lead from their page to invite them to an assessment. It will appear here once you do."
          placement={EmptyStatePlacement.InBox}
        />
      </ListBox>
    );
  }

  return <AssessmentList orgSlug={orgSlug} assessments={assessments} />;
}
