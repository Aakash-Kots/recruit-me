import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { AssessmentList } from "@/app/org/[orgSlug]/assessments/components/assessment-list";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { resolveEarliestRefreshAt } from "@/lib/helpers/assessments/resolve-earliest-refresh-at";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox } from "@/shared-components/list-box";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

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
          description="Issue a brief to a candidate from their page to invite them to an assessment. It will appear here once you do."
          placement={EmptyStatePlacement.InBox}
        />
      </ListBox>
    );
  }

  const serverNow = new Date();
  return (
    <>
      <RefreshAtInstant
        instant={resolveEarliestRefreshAt({ assessments, now: serverNow })}
        serverNow={serverNow}
      />
      <AssessmentList orgSlug={orgSlug} assessments={assessments} />
    </>
  );
}
