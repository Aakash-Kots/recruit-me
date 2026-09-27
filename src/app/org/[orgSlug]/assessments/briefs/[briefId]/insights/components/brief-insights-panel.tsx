import { PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { notFound, redirect } from "next/navigation";
import { BriefEditorHeader } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor-header";
import { BriefSectionTabs } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-section-tabs";
import { BriefCohortFilterRow } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/components/brief-cohort-filter-row";
import { BriefCohortList } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/components/brief-cohort-list";
import { BriefCohortTiles } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/components/brief-cohort-tiles";
import { BriefEvalDistributions } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/components/brief-eval-distributions";
import { BriefInsightsReveal } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/components/brief-insights-reveal";
import {
  AssessmentListCard,
  AssessmentListCards,
} from "@/app/org/[orgSlug]/assessments/components/assessment-list-card";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefCohortSegment, BriefFunnelOutcome } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OrgAssessmentsTab, OrgSection } from "@/lib/enums/organizations";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import { readBriefInsightsUrlState } from "@/lib/helpers/assessments/read-brief-insights-url-state";
import { resolveEarliestRefreshAt } from "@/lib/helpers/assessments/resolve-earliest-refresh-at";
import {
  buildOrgBriefRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  AssessmentSummary,
  BriefInsightsRawSearchParams,
} from "@/lib/types/assessments";
import { requireWorkspace } from "@/server/organizations";
import { loadBriefCohortInsights } from "@/server/services/assessment-briefs/load-brief-cohort-insights";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox } from "@/shared-components/list-box";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefInsightsPanelProps = {
  orgSlug: string;
  briefId: string;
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
    <AssessmentListCards>
      {assessments.map((assessment) => (
        <AssessmentListCard
          key={assessment.id}
          orgSlug={orgSlug}
          assessment={assessment}
          hasBriefTitle={false}
        />
      ))}
    </AssessmentListCards>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Member-level on purpose, unlike the editor beside it: reading how a brief is
// doing is everyone's business, changing it is a manager's.
/** How one brief is performing: the headline tiles, the level spread per eval, and everyone it was sent to. */
export async function BriefInsightsPanel({
  orgSlug,
  briefId,
  rawSearchParams,
}: BriefInsightsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const urlState = readBriefInsightsUrlState(rawSearchParams);
  const serverNow = new Date();
  const insights = await loadBriefCohortInsights({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    briefId,
    briefVersion: urlState.version,
    now: serverNow,
  }).catch((error: unknown) => {
    if (error instanceof BriefNotFoundError) notFound();
    throw error;
  });

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const sentCount = insights.versions.reduce(
    (total, option) => total + option.assessmentCount,
    0,
  );
  // Until the brief is sent there is nothing to read here, and its tabs are hidden,
  // so a manager would have no way back to the editor.
  if (isManager && sentCount === 0) redirect(buildOrgBriefRoute({ slug: orgSlug, briefId }));
  const briefsRoute = buildOrgTabRoute({
    slug: orgSlug,
    section: OrgSection.Assessments,
    tab: OrgAssessmentsTab.Briefs,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Assessments",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Assessments }),
          },
          { label: "Briefs", href: briefsRoute },
          { label: insights.brief.title, href: null },
        ]}
      />

      <BriefEditorHeader
        organizationId={workspace.organizationId}
        brief={insights.brief}
        canChangeStatus={isManager}
        tabs={
          isManager && sentCount > 0 ? (
            <BriefSectionTabs orgSlug={orgSlug} briefId={briefId} sentCount={sentCount} />
          ) : undefined
        }
      />

      {sentCount === 0 ? (
        <ListBox>
          <EmptyState
            icon={PaperPlaneTilt}
            title="Not sent yet"
            description="Once this brief is active, issue it to a lead from their page. Every assessment sent from it will be listed here."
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
                  emptyMessage="Nobody is working on this brief right now."
                />
              }
              didNotFinishList={
                <CohortSegmentList
                  orgSlug={orgSlug}
                  assessments={insights.didNotFinish}
                  emptyMessage="Everyone sent this brief has finished or is still going."
                />
              }
            />
          </BriefInsightsReveal>
        </>
      )}
    </div>
  );
}
