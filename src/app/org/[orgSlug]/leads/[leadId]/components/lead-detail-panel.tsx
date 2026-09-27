import { notFound } from "next/navigation";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { AssessmentCard } from "@/app/org/[orgSlug]/leads/[leadId]/components/assessment-card";
import { LeadHeader } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-header";
import { LeadNotes } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-notes";
import { LeadProfilePanel } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-profile-panel";
import { LeadTimeline } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-timeline";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentBriefStatus,
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { Card, CardContent } from "@/shadcn-components/card";
import { CopilotContextPill } from "@/shared-components/copilot-context-pill";
import { requireWorkspace } from "@/server/organizations";
import { listLeadAssessments } from "@/server/services/assessments/list-lead-assessments";
import { loadLeadDetail } from "@/server/services/leads/load-lead-detail";
import { listRoleAssessments } from "@/server/services/roles/list-role-assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadDetailPanelProps = {
  orgSlug: string;
  leadId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the lead in one go, and lays out its two columns. */
export async function LeadDetailPanel({
  orgSlug,
  leadId,
}: LeadDetailPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  // A lead belonging to another workspace and one that never existed are the
  // same answer, so an id cannot be used to probe for people.
  const detail = await loadLeadDetail({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    leadId,
  }).catch((error: unknown) => {
    if (error instanceof LeadNotFoundError) notFound();
    throw error;
  });

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const [assessments, roleAssessments] = await Promise.all([
    listLeadAssessments({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      leadId,
    }),
    isManager
      ? listRoleAssessments({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
          roleIds: [detail.lead.roleId],
        })
      : Promise.resolve([]),
  ]);
  const sendableAssessments = (roleAssessments[0]?.roleAssessments ?? []).filter(
    (entry) => entry.brief.status === AssessmentBriefStatus.Active,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <LeadHeader
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        lead={detail.lead}
        candidate={detail.candidate}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <LeadProfilePanel
          candidate={detail.candidate}
          verdicts={detail.verdicts}
          repositories={detail.repositories}
          citedEvidence={detail.citedEvidence}
        />

        <div className="flex flex-col gap-6">
          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Assessments</h2>
              {isManager ? (
                <IssueAssessmentForm
                  organizationId={workspace.organizationId}
                  trigger={IssueAssessmentTrigger.Primary}
                  targetKind={IssueAssessmentTargetKind.Lead}
                  leads={[
                    {
                      leadId,
                      roleName: detail.lead.roleName,
                      roleAssessments: sendableAssessments,
                    },
                  ]}
                />
              ) : null}
              {assessments.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No assessments issued to this lead yet.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {assessments.map((assessment) => (
                    <AssessmentCard
                      key={assessment.id}
                      orgSlug={orgSlug}
                      assessment={assessment}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Timeline</h2>
              <LeadTimeline orgSlug={orgSlug} entries={detail.timeline} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Notes</h2>
              <LeadNotes
                organizationId={workspace.organizationId}
                leadId={leadId}
                notes={detail.notes}
                viewerUserId={workspace.userId}
              />
            </CardContent>
          </Card>
        </div>
      </div>

      <CopilotContextPill
        orgSlug={orgSlug}
        focus={[
          { kind: CopilotEntityKind.Lead, id: leadId },
          {
            kind: CopilotEntityKind.Candidate,
            id: detail.candidate.candidateProfileId,
          },
        ]}
        subjectLabel={detail.candidate.name}
      />
    </div>
  );
}
