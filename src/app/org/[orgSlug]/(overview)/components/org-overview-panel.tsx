import { AttentionBox } from "@/app/org/[orgSlug]/(overview)/components/attention-box";
import { MembersList } from "@/app/org/[orgSlug]/(overview)/components/members-list";
import { OpenPipelinesBox } from "@/app/org/[orgSlug]/(overview)/components/open-pipelines-box";
import { OverviewHeader } from "@/app/org/[orgSlug]/(overview)/components/overview-header";
import { OverviewStats } from "@/app/org/[orgSlug]/(overview)/components/overview-stats";
import { buildOverviewAttentionItems } from "@/lib/helpers/organizations/build-overview-attention-items";
import { buildOverviewStats } from "@/lib/helpers/organizations/build-overview-stats";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { listOrganizationCalls } from "@/server/services/calls/list-organization-calls";
import { countActiveCandidates } from "@/server/services/candidates/count-active-candidates";
import { listOrganizationMembers } from "@/server/services/organizations/list-organization-members";
import { listPipelines } from "@/server/services/pipelines/list-pipelines";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgOverviewPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace overview: headline numbers, what is waiting on the team, open pipelines and who is in it. */
export async function OrgOverviewPanel({ orgSlug }: OrgOverviewPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };
  const [pipelines, assessments, calls, members, activeCandidateCount] =
    await Promise.all([
      listPipelines(scope),
      listOrganizationAssessments(scope),
      listOrganizationCalls(scope),
      listOrganizationMembers(scope),
      countActiveCandidates(scope),
    ]);
  const now = new Date();

  return (
    <div className="flex w-full flex-col gap-6">
      <OverviewHeader workspace={workspace} memberCount={members.length} />
      <OverviewStats
        stats={buildOverviewStats({
          activeCandidateCount,
          assessments,
          calls,
          now,
        })}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <AttentionBox
            orgSlug={orgSlug}
            items={buildOverviewAttentionItems({ assessments, calls, now })}
          />
          <OpenPipelinesBox
            organizationId={workspace.organizationId}
            orgSlug={orgSlug}
            pipelines={pipelines}
          />
        </div>
        <MembersList orgSlug={orgSlug} members={members} />
      </div>
    </div>
  );
}
