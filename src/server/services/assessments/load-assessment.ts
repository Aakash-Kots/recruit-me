import { eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { toCandidateDisplayName } from "@/lib/helpers/candidate-profile/to-candidate-display-name";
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
} from "@/server/db/schema";
import {
  findAssessmentForCandidate,
  findAssessmentForOrganization,
  findAssessmentRepository,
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

// The workspace view: milestones, the pinned brief version, and the repository
// link. isOverdue is computed for display only; no cron acts on it until PR 09.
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

  // Read from the profile rather than joined from `user`: an imported profile
  // has no user row, and an inner join would render the candidate nameless.
  const [candidate] = await database
    .select({ displayName: candidateProfile.displayName })
    .from(candidateProfile)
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
  const status = toAssessmentStatus(row.status);

  return {
    id: row.id,
    leadId: row.leadId,
    status,
    briefId: row.briefId,
    briefTitle: brief?.title ?? "",
    briefVersion: row.briefVersion,
    candidateName: toCandidateDisplayName(candidate?.displayName ?? null),
    disclosureVersion: row.disclosureVersion,
    dueAt: row.dueAt,
    isOverdue: isAssessmentOverdue({ status, dueAt: row.dueAt, now: new Date() }),
    submissionPullRequestNumber: row.submissionPullRequestNumber,
    provisioningError: row.provisioningError,
    milestones: toAssessmentMilestones(row),
    repository: repository ? toAssessmentRepositoryView(repository) : null,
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
  const status = toAssessmentStatus(row.status);

  return {
    id: row.id,
    status,
    workspaceName: workspace?.name ?? "",
    briefTitle: brief.title,
    briefBody: brief.body,
    expectedHours: brief.expectedHours,
    deadlineDays: brief.deadlineDays,
    dueAt: row.dueAt,
    isOverdue: isAssessmentOverdue({ status, dueAt: row.dueAt, now: new Date() }),
    disclosure: resolveVisibilityDisclosure(row.disclosureVersion),
    hasLinkedGithub: linked !== undefined,
    submissionPullRequestNumber: row.submissionPullRequestNumber,
    repository: repository ? toAssessmentRepositoryView(repository) : null,
  };
}
