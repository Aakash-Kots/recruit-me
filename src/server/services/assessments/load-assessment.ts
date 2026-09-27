import { and, count, eq } from "drizzle-orm";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { isEmptySubmission } from "@/lib/helpers/assessments/is-empty-submission";
import { resolveStartEligibility } from "@/lib/helpers/assessments/resolve-start-eligibility";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import {
  toAssessmentRepositoryStatus,
  toAssessmentStatus,
} from "@/lib/helpers/assessments/to-assessment-status";
import type {
  AssessmentBusinessDetail,
  AssessmentCandidateDetail,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentBrief,
  assessmentCommit,
  candidateProfile,
  githubAccount,
  lead,
  organization,
  role,
  user,
} from "@/server/db/schema";
import {
  findAssessmentForCandidate,
  findAssessmentForOrganization,
  findAssessmentRepository,
  readAssessmentClock,
  readAssessmentCollectionReason,
  toAssessmentMilestones,
  toAssessmentRepositoryView,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { listRoleStageSummaries } from "@/server/services/roles/helpers";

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
    .select({
      title: assessmentBrief.title,
      expectedHours: assessmentBrief.expectedHours,
    })
    .from(assessmentBrief)
    .where(eq(assessmentBrief.id, row.briefId))
    .limit(1);

  const [candidate] = await database
    .select({ name: user.name, image: user.image })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(candidateProfile.id, row.candidateProfileId))
    .limit(1);

  // The lead's role and stage, so the complete form can offer the stages it may
  // move them to without a page reaching into the roles service folder itself.
  const [leadRow] = await database
    .select({
      roleId: lead.roleId,
      roleName: role.name,
      currentStageId: lead.currentStageId,
    })
    .from(lead)
    .innerJoin(role, eq(role.id, lead.roleId))
    .where(eq(lead.id, row.leadId))
    .limit(1);
  const stages = leadRow
    ? await listRoleStageSummaries({
        roleId: leadRow.roleId,
        database,
      })
    : [];

  const repository = await findAssessmentRepository({ assessmentId, database });
  const [lateCommits] = repository
    ? await database
        .select({ total: count() })
        .from(assessmentCommit)
        .where(
          and(
            eq(assessmentCommit.assessmentRepositoryId, repository.id),
            eq(assessmentCommit.afterDeadline, true),
          ),
        )
    : [];
  const { clock, invitation } = await readAssessmentClock({
    row,
    now: new Date(),
    database,
  });
  const status = toAssessmentStatus(row.status);
  const format = toAssessmentFormat(row.format);

  return {
    id: row.id,
    leadId: row.leadId,
    candidateProfileId: row.candidateProfileId,
    status,
    briefId: row.briefId,
    briefTitle: brief?.title ?? "",
    briefVersion: row.briefVersion,
    expectedHours: brief?.expectedHours ?? null,
    candidateName: candidate?.name ?? "",
    candidateImage: candidate?.image ?? null,
    disclosureVersion: row.disclosureVersion,
    environment: toAssessmentEnvironment(row.environment),
    format,
    dueAt: row.dueAt,
    startBy: row.startBy,
    isOverdue: isAssessmentOverdue({ format, clock }),
    submissionHeadSha: row.submissionHeadSha,
    isEmptySubmission: isEmptySubmission({
      submissionHeadSha: row.submissionHeadSha,
      baselineSha: repository?.baselineSha ?? null,
    }),
    collectionReason: readAssessmentCollectionReason(row),
    afterDeadlineCommitCount: lateCommits?.total ?? 0,
    provisioningError: row.provisioningError,
    milestones: toAssessmentMilestones(row),
    repository: repository ? toAssessmentRepositoryView(repository) : null,
    invitation:
      invitation === null
        ? null
        : { expiresAt: invitation.expiresAt, timeZone: invitation.timeZone },
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    roleId: leadRow?.roleId ?? "",
    roleName: leadRow?.roleName ?? "",
    currentStageId: leadRow?.currentStageId ?? null,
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
  const now = new Date();
  const { clock, invitation } = await readAssessmentClock({
    row,
    now,
    database,
  });
  const status = toAssessmentStatus(row.status);
  const environment = toAssessmentEnvironment(row.environment);
  const format = toAssessmentFormat(row.format);

  return {
    id: row.id,
    status,
    workspaceName: workspace?.name ?? "",
    briefTitle: brief.title,
    briefBody: brief.body,
    expectedHours: brief.expectedHours,
    deadlineDays: brief.deadlineDays,
    dueAt: row.dueAt,
    isOverdue: isAssessmentOverdue({ format, clock }),
    invitationExpiresAt: invitation?.expiresAt ?? null,
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    environment,
    format,
    timeLimitMinutes: row.timeLimitMinutes,
    startWindowHours: row.startWindowHours,
    startBy: row.startBy,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    collectionReason: readAssessmentCollectionReason(row),
    startEligibility: resolveStartEligibility({
      status,
      startBy: row.startBy,
      repositoryStatus: repository
        ? toAssessmentRepositoryStatus(repository.status)
        : null,
      now,
    }),
    // Before acceptance nothing is stamped, so the preview falls back to the
    // version this environment will be accepted under.
    disclosure: resolveVisibilityDisclosure(
      row.disclosureVersion ?? resolveEnvironmentDisclosureVersion(environment),
    ),
    hasLinkedGithub: linked !== undefined,
    submissionHeadSha: row.submissionHeadSha,
    repository: repository ? toAssessmentRepositoryView(repository) : null,
  };
}
