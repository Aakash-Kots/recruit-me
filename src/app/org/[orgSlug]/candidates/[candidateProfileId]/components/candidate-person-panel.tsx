import { ClipboardText } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CandidateCurrentAssessment } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-current-assessment";
import { CandidateOtherAssessments } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-other-assessments";
import { CandidatePersonHeader } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-person-header";
import { CandidatePersonKpiStrip } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-person-kpi-strip";
import { CandidatePersonRail } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-person-rail";
import { CandidateWorkingSummary } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-working-summary";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus, AssessmentStatus } from "@/lib/enums/assessments";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { OrgSection } from "@/lib/enums/organizations";
import { CandidateNotFoundError } from "@/lib/errors/candidates";
import { pickSelectedAssessment } from "@/lib/helpers/assessments/pick-selected-assessment";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  CandidateAssessmentReads,
  IssueAssessmentRoleCandidateOption,
} from "@/lib/types/candidates";
import { Skeleton } from "@/shadcn-components/skeleton";
import { requireWorkspace } from "@/server/organizations";
import { listAssessmentPullRequestViews } from "@/server/services/assessment-activity/list-pull-requests";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { loadBusinessFollowUpSummary } from "@/server/services/assessment-follow-ups/load-business-follow-up-summary";
import { loadCandidatePerson } from "@/server/services/candidates/load-candidate-person";
import { listRoleAssessments } from "@/server/services/roles/list-role-assessments";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { CopilotContextPill } from "@/shared-components/copilot-context-pill";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatePersonPanelProps = {
  orgSlug: string;
  candidateProfileId: string;
  /** The `?assessment=` param, unvalidated: it may name nothing of theirs. */
  requestedAssessmentId: string | undefined;
};

type StartAssessmentReadsInput = {
  organizationId: string;
  actorUserId: string;
  assessment: AssessmentSummary;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Started, not awaited: each section suspends on only the reads it needs.
function startAssessmentReads({
  organizationId,
  actorUserId,
  assessment,
}: StartAssessmentReadsInput): CandidateAssessmentReads {
  const input = { organizationId, actorUserId, assessmentId: assessment.id };
  return {
    assessment,
    dashboard: loadBusinessAssessmentDashboard(input),
    followUp: loadBusinessFollowUpSummary(input),
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Header and strip read the headline assessment, the card the focused one; when
// they match they share reads, and keying on the focus swaps in skeletons.
/** Gates access, reads the person, and lays out their scorecard, focused assessment and rail. */
export async function CandidatePersonPanel({
  orgSlug,
  candidateProfileId,
  requestedAssessmentId,
}: CandidatePersonPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const now = new Date();

  const person = await loadCandidatePerson({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    candidateProfileId,
  }).catch((error: unknown) => {
    if (error instanceof CandidateNotFoundError) notFound();
    throw error;
  });

  // Issuing needs a live role candidate to hang the assessment on, and only a manager
  // may issue, so everyone else gets no role's assessments read at all.
  const activeRoleCandidates = isManager
    ? person.roleCandidates.filter((roleCandidate) => roleCandidate.status === RoleCandidateStatus.Active)
    : [];
  const roleAssessments =
    activeRoleCandidates.length === 0
      ? []
      : await listRoleAssessments({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
          roleIds: activeRoleCandidates.map((roleCandidate) => roleCandidate.roleId),
        });
  const assessmentsByRoleId = new Map(
    roleAssessments.map((entry) => [entry.roleId, entry.roleAssessments]),
  );
  const issuableRoleCandidates: IssueAssessmentRoleCandidateOption[] = activeRoleCandidates.map((roleCandidate) => ({
    roleCandidateId: roleCandidate.roleCandidateId,
    roleName: roleCandidate.roleName,
    roleAssessments: (assessmentsByRoleId.get(roleCandidate.roleId) ?? []).filter(
      (entry) => entry.status === RoleAssessmentStatus.Active,
    ),
  }));

  const headlineAssessment = person.assessments[0] ?? null;
  const focusedAssessment = pickSelectedAssessment({
    assessments: person.assessments,
    requestedAssessmentId,
  });
  const readsFor = (assessment: AssessmentSummary) =>
    startAssessmentReads({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessment,
    });
  const headline = headlineAssessment === null ? null : readsFor(headlineAssessment);
  const focused =
    focusedAssessment === null
      ? null
      : focusedAssessment.id === headline?.assessment.id
        ? headline
        : readsFor(focusedAssessment);

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Candidates",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Candidates }),
          },
          { label: person.candidate.name, href: null },
        ]}
      />

      <CandidatePersonHeader
        organizationId={workspace.organizationId}
        person={person}
        issuableRoleCandidates={issuableRoleCandidates}
        now={now}
      />

      <Suspense
        fallback={<Skeleton className="h-20 w-full rounded-xl motion-reduce:animate-none" />}
      >
        <CandidatePersonKpiStrip person={person} headline={headline} now={now} />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {focused === null ? (
            <ListBox>
              <EmptyState
                icon={ClipboardText}
                title="No assessments yet"
                description="Issued assessments show their progress here."
                placement={EmptyStatePlacement.InBox}
              />
            </ListBox>
          ) : (
            <>
              <Suspense
                key={`current-${focused.assessment.id}`}
                fallback={<Skeleton className="h-40 w-full rounded-md motion-reduce:animate-none" />}
              >
                <CandidateCurrentAssessment
                  orgSlug={orgSlug}
                  reads={focused}
                  pullRequestsPromise={listAssessmentPullRequestViews({
                    organizationId: workspace.organizationId,
                    actorUserId: workspace.userId,
                    assessmentId: focused.assessment.id,
                  })}
                  now={now}
                  roleName={
                    person.roleCandidates.find((roleCandidate) => roleCandidate.roleCandidateId === focused.assessment.roleCandidateId)
                      ?.roleName ?? null
                  }
                />
              </Suspense>

              <Suspense
                key={`summary-${focused.assessment.id}`}
                fallback={<Skeleton className="h-48 w-full rounded-md motion-reduce:animate-none" />}
              >
                <CandidateWorkingSummary dashboardPromise={focused.dashboard} />
              </Suspense>

              <CandidateOtherAssessments
                orgSlug={orgSlug}
                candidateProfileId={candidateProfileId}
                assessments={person.assessments.filter(
                  (assessment) => assessment.id !== focused.assessment.id,
                )}
                roleCandidates={person.roleCandidates}
              />
            </>
          )}
        </div>

        <CandidatePersonRail orgSlug={orgSlug} person={person} now={now} />
      </div>

      <CopilotContextPill
        orgSlug={orgSlug}
        focus={[{ kind: CopilotEntityKind.Candidate, id: candidateProfileId }]}
        subjectLabel={person.candidate.name}
      />
    </div>
  );
}
