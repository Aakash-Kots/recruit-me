import { notFound } from "next/navigation";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { AssessmentCard } from "@/app/org/[orgSlug]/role-candidates/[roleCandidateId]/components/assessment-card";
import { RoleCandidateHeader } from "@/app/org/[orgSlug]/role-candidates/[roleCandidateId]/components/role-candidate-header";
import { RoleCandidateNotes } from "@/app/org/[orgSlug]/role-candidates/[roleCandidateId]/components/role-candidate-notes";
import { RoleCandidateProfilePanel } from "@/app/org/[orgSlug]/role-candidates/[roleCandidateId]/components/role-candidate-profile-panel";
import { RoleCandidateTimeline } from "@/app/org/[orgSlug]/role-candidates/[roleCandidateId]/components/role-candidate-timeline";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  RoleAssessmentStatus,
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { RoleCandidateNotFoundError } from "@/lib/errors/role-candidates";
import { Card, CardContent } from "@/shadcn-components/card";
import { CopilotContextPill } from "@/shared-components/copilot-context-pill";
import { requireWorkspace } from "@/server/organizations";
import { listRoleCandidateAssessments } from "@/server/services/assessments/list-role-candidate-assessments";
import { loadRoleCandidateDetail } from "@/server/services/role-candidates/load-role-candidate-detail";
import { listRoleAssessments } from "@/server/services/roles/list-role-assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateDetailPanelProps = {
  orgSlug: string;
  roleCandidateId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the role candidate in one go, and lays out its two columns. */
export async function RoleCandidateDetailPanel({
  orgSlug,
  roleCandidateId,
}: RoleCandidateDetailPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  // A role candidate belonging to another workspace and one that never existed are the
  // same answer, so an id cannot be used to probe for people.
  const detail = await loadRoleCandidateDetail({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    roleCandidateId,
  }).catch((error: unknown) => {
    if (error instanceof RoleCandidateNotFoundError) notFound();
    throw error;
  });

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const [assessments, roleAssessments] = await Promise.all([
    listRoleCandidateAssessments({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      roleCandidateId,
    }),
    isManager
      ? listRoleAssessments({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
          roleIds: [detail.roleCandidate.roleId],
        })
      : Promise.resolve([]),
  ]);
  const sendableAssessments = (roleAssessments[0]?.roleAssessments ?? []).filter(
    (entry) => entry.status === RoleAssessmentStatus.Active,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <RoleCandidateHeader
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        roleCandidate={detail.roleCandidate}
        candidate={detail.candidate}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RoleCandidateProfilePanel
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
                  targetKind={IssueAssessmentTargetKind.RoleCandidate}
                  roleCandidates={[
                    {
                      roleCandidateId,
                      roleName: detail.roleCandidate.roleName,
                      roleAssessments: sendableAssessments,
                    },
                  ]}
                />
              ) : null}
              {assessments.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No assessments issued to this candidate yet.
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
              <RoleCandidateTimeline orgSlug={orgSlug} entries={detail.timeline} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Notes</h2>
              <RoleCandidateNotes
                organizationId={workspace.organizationId}
                roleCandidateId={roleCandidateId}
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
          { kind: CopilotEntityKind.RoleCandidate, id: roleCandidateId },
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
