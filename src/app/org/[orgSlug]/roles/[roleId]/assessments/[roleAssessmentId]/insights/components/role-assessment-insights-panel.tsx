import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { notFound, redirect } from "next/navigation";
import { RoleAssessmentEditorHeader } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-editor-header";
import { RoleAssessmentSectionTabs } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-section-tabs";
import { BriefCohortFilterRow } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-cohort-filter-row";
import { BriefCohortList } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-cohort-list";
import { BriefCohortTiles } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-cohort-tiles";
import { BriefEvalDistributions } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-eval-distributions";
import { BriefInsightsReveal } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-insights-reveal";
import { AssessmentListCard } from "@/app/org/[orgSlug]/assessments/components/assessment-list-card";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefCohortSegment, BriefFunnelOutcome } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { readBriefInsightsUrlState } from "@/lib/helpers/assessments/read-brief-insights-url-state";
import { resolveEarliestRefreshAt } from "@/lib/helpers/assessments/resolve-earliest-refresh-at";
import {
  buildOrgRoleAssessmentRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  AssessmentSummary,
  BriefInsightsRawSearchParams,
} from "@/lib/types/assessments";
import { requireWorkspace } from "@/server/organizations";
import { loadRoleAssessmentInsights } from "@/server/services/roles/load-role-assessment-insights";
import { AssessmentCardGrid } from "@/shared-components/assessment-card";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox } from "@/shared-components/list-box";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentInsightsPanelProps = {
  orgSlug: string;
  roleId: string;
  roleAssessmentId: string;
  rawSearchParams: BriefInsightsRawSearchParams;
};

type CohortSegmentListProps = {
  orgSlug: string;
  assessments: AssessmentSummary[];
  emptyMessage: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CohortSegmentList({ orgSlug, assessments, emptyMessage }: CohortSegmentListProps) {
  if (assessments.length === 0) {
    return (
      <p className="border-border text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
        {emptyMessage}
      </p>
    );
  }

  return (
    <AssessmentCardGrid>
      {assessments.map((assessment) => (
        <AssessmentListCard
          key={assessment.id}
          orgSlug={orgSlug}
          assessment={assessment}
          hasBriefTitle={false}
        />
      ))}
    </AssessmentCardGrid>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Member-level on purpose, unlike the editor beside it: reading how an assessment
// is doing is everyone's business, changing it is a manager's.
/** How one role assessment is performing: the headline tiles, the level spread per eval, and everyone it was sent to. */
export async function RoleAssessmentInsightsPanel({
  orgSlug,
  roleId,
  roleAssessmentId,
  rawSearchParams,
}: RoleAssessmentInsightsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const urlState = readBriefInsightsUrlState(rawSearchParams);
  const serverNow = new Date();
  const insights = await loadRoleAssessmentInsights({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    roleAssessmentId,
    roleAssessmentVersion: urlState.version,
    now: serverNow,
  }).catch((error: unknown) => {
    if (error instanceof RoleAssessmentNotFoundError) notFound();
    throw error;
  });
  if (insights.roleAssessment.roleId !== roleId) notFound();

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const sentCount = insights.versions.reduce(
    (total, option) => total + option.assessmentCount,
    0,
  );
  // Until it is sent there is nothing to read here, and its tabs are hidden,
  // so a manager would have no way back to the editor.
  if (isManager && sentCount === 0) {
    redirect(buildOrgRoleAssessmentRoute({ slug: orgSlug, roleId, roleAssessmentId }));
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Roles",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
          },
          { label: insights.roleName, href: buildOrgRoleRoute({ slug: orgSlug, roleId }) },
          { label: insights.roleAssessment.title, href: null },
        ]}
      />

      <RoleAssessmentEditorHeader
        organizationId={workspace.organizationId}
        roleAssessment={insights.roleAssessment}
        canChangeStatus={isManager}
        tabs={
          isManager && sentCount > 0 ? (
            <RoleAssessmentSectionTabs
              orgSlug={orgSlug}
              roleId={roleId}
              roleAssessmentId={roleAssessmentId}
              sentCount={sentCount}
            />
          ) : undefined
        }
      />

      {sentCount === 0 ? (
        <ListBox>
          <EmptyState
            icon={PaperPlaneTilt}
            title="Not sent yet"
            description="Once this assessment is active, send it to a candidate on the role. Every attempt will be listed here."
            placement={EmptyStatePlacement.InBox}
          />
        </ListBox>
      ) : (
        <>
          <RefreshAtInstant
            instant={resolveEarliestRefreshAt({
              assessments: [...insights.inProgress, ...insights.didNotFinish],
              now: serverNow,
            })}
            serverNow={serverNow}
          />

          <BriefCohortFilterRow versions={insights.versions} version={insights.version} />

          <BriefCohortTiles outcomeCounts={insights.outcomeCounts} time={insights.time} />

          <BriefInsightsReveal position={5}>
            <BriefEvalDistributions distributions={insights.distributions} />
          </BriefInsightsReveal>

          <BriefInsightsReveal position={6}>
            <BriefCohortList
              key={insights.version ?? "all"}
              orgSlug={orgSlug}
              initialUrlState={urlState}
              collectedRows={insights.collectedRows}
              evalColumns={insights.distributions.panels.map((panel) => panel.eval)}
              hasVersionColumn={insights.versions.length > 1}
              serverNow={serverNow}
              segmentCounts={{
                [BriefCohortSegment.Collected]:
                  insights.outcomeCounts[BriefFunnelOutcome.Collected],
                [BriefCohortSegment.InProgress]: insights.inProgress.length,
                [BriefCohortSegment.DidNotFinish]: insights.didNotFinish.length,
              }}
              inProgressList={
                <CohortSegmentList
                  orgSlug={orgSlug}
                  assessments={insights.inProgress}
                  emptyMessage="Nobody is working on this assessment right now."
                />
              }
              didNotFinishList={
                <CohortSegmentList
                  orgSlug={orgSlug}
                  assessments={insights.didNotFinish}
                  emptyMessage="Everyone sent this assessment has finished or is still going."
                />
              }
            />
          </BriefInsightsReveal>
        </>
      )}
    </div>
  );
}
