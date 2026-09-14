import { eq } from "drizzle-orm";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { AssessmentClockState } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type {
  AssessmentBusinessDetail,
  AssessmentCandidateDetail,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentBrief,
  candidateProfile,
  githubAccount,
  lead,
  organization,
  user,
} from "@/server/db/schema";
import {
  findAssessmentForCandidate,
  findAssessmentForOrganization,
  findAssessmentRepository,
  readAssessmentClock,
  toAssessmentMilestones,
  toAssessmentRepositoryView,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { listPipelineStageSummaries } from "@/server/services/pipelines/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBusinessAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type LoadCandidateAssessmentInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The workspace view: milestones, the pinned brief version, the repository link,
// and the invitation's expiry. isOverdue is judged at read, for display only.
/** Everything the business assessment detail page reads. */
export async function loadBusinessAssessment({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: LoadBusinessAssessmentInput): Promise<AssessmentBusinessDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const [brief] = await database
    .select({ title: assessmentBrief.title })
    .from(assessmentBrief)
    .where(eq(assessmentBrief.id, row.briefId))
    .limit(1);

  const [candidate] = await database
    .select({ name: user.name })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(candidateProfile.id, row.candidateProfileId))
    .limit(1);

  // The lead's pipeline, so the complete form can offer the stages it may move
  // them to without a page reaching into the pipelines service folder itself.
  const [leadRow] = await database
    .select({ pipelineId: lead.pipelineId })
    .from(lead)
    .where(eq(lead.id, row.leadId))
    .limit(1);
  const stages = leadRow
    ? await listPipelineStageSummaries({
        pipelineId: leadRow.pipelineId,
        database,
      })
    : [];

  const repository = await findAssessmentRepository({ assessmentId, database });
  const { clock, invitation } = await readAssessmentClock({
    row,
    now: new Date(),
    database,
  });
  const status = toAssessmentStatus(row.status);

  return {
    id: row.id,
    leadId: row.leadId,
    status,
    briefId: row.briefId,
    briefTitle: brief?.title ?? "",
    briefVersion: row.briefVersion,
    candidateName: candidate?.name ?? "",
    disclosureVersion: row.disclosureVersion,
    environment: toAssessmentEnvironment(row.environment),
    dueAt: row.dueAt,
    isOverdue: clock === AssessmentClockState.DeadlinePassed,
    submissionPullRequestNumber: row.submissionPullRequestNumber,
    provisioningError: row.provisioningError,
    milestones: toAssessmentMilestones(row),
    repository: repository ? toAssessmentRepositoryView(repository) : null,
    invitation:
      invitation === null
        ? null
        : { expiresAt: invitation.expiresAt, timeZone: invitation.timeZone },
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    pipelineId: leadRow?.pipelineId ?? "",
    stages,
  };
}

// The candidate view: brief prose, the resolved disclosure, whether GitHub is
// linked, and the repository once provisioned. It never carries lead, stage,
// notes, or score.
/** Everything the candidate assessment page reads. */
export async function loadCandidateAssessment({
  userId,
  assessmentId,
  database = dbRead,
}: LoadCandidateAssessmentInput): Promise<AssessmentCandidateDetail> {
  const row = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const [brief] = await database
    .select({
      title: assessmentBrief.title,
      body: assessmentBrief.body,
      expectedHours: assessmentBrief.expectedHours,
      deadlineDays: assessmentBrief.deadlineDays,
    })
    .from(assessmentBrief)
    .where(eq(assessmentBrief.id, row.briefId))
    .limit(1);
  if (!brief) throw new AssessmentNotFoundError();

  const [workspace] = await database
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, row.organizationId))
    .limit(1);

  const [linked] = await database
    .select({ id: githubAccount.id })
    .from(githubAccount)
    .where(eq(githubAccount.candidateProfileId, row.candidateProfileId))
    .limit(1);

  const repository = await findAssessmentRepository({ assessmentId, database });
  const { clock, invitation } = await readAssessmentClock({
    row,
    now: new Date(),
    database,
  });
  const status = toAssessmentStatus(row.status);
  const environment = toAssessmentEnvironment(row.environment);

  return {
    id: row.id,
    status,
    workspaceName: workspace?.name ?? "",
    briefTitle: brief.title,
    briefBody: brief.body,
    expectedHours: brief.expectedHours,
    deadlineDays: brief.deadlineDays,
    dueAt: row.dueAt,
    isOverdue: clock === AssessmentClockState.DeadlinePassed,
    invitationExpiresAt: invitation?.expiresAt ?? null,
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    environment,
    // Before acceptance nothing is stamped, so the preview falls back to the
    // version this environment will be accepted under.
    disclosure: resolveVisibilityDisclosure(
      row.disclosureVersion ?? resolveEnvironmentDisclosureVersion(environment),
    ),
    hasLinkedGithub: linked !== undefined,
    submissionPullRequestNumber: row.submissionPullRequestNumber,
    repository: repository ? toAssessmentRepositoryView(repository) : null,
  };
}
