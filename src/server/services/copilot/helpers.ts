import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  max,
  or,
  type SQL,
} from "drizzle-orm";
import {
  ASSESSMENT_COLLECTED_STATUSES,
  ROLE_ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import { CAPTURE_QUERY_UNAVAILABLE_SENTENCES } from "@/lib/constants/capture";
import { CaptureQueryUnavailableReason } from "@/lib/enums/capture-query";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { EvalEvidenceKind } from "@/lib/enums/assessment-evals";
import {
  CopilotActionStatus,
  CopilotEntityKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import {
  CopilotEntityNotFoundError,
  CopilotThreadNotFoundError,
  CopilotToolUnavailableError,
} from "@/lib/errors/copilot";
import { hasBehavioralDisclosure } from "@/lib/helpers/assessments/has-behavioral-disclosure";
import { toRoleAssessmentStatus } from "@/lib/helpers/assessments/to-role-assessment-status";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { toEvalEvidenceKey } from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import { escapeLikePattern } from "@/lib/helpers/common/escape-like-pattern";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import { toFirstLineSnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type { CopilotActionView } from "@/lib/schemas";
import type {
  CopilotAssessmentScope,
  CopilotCommitPage,
  CopilotEntityMatch,
} from "@/lib/types/copilot";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentCommit,
  assessmentRepository,
  candidateProfile,
  copilotAction,
  copilotThread,
  roleCandidate,
  role,
  roleAssessment,
  user,
} from "@/server/db/schema";
import type { CopilotAction } from "@/server/db/types";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RequireCopilotAssessmentInput = {
  organizationId: string;
  assessmentId: string;
  database: DbOrTransaction;
};

type ResolveCopilotThreadAccessInput = {
  organizationId: string;
  userId: string;
  threadId: string;
  database: DbOrTransaction;
};

// Search matches by name and focus resolution matches by id; both run the same
// org-scoped query per kind so a record is labeled identically either way.
type CopilotEntityFilter = { ids: readonly string[] } | { query: string };

type FindCopilotEntitiesInput = {
  organizationId: string;
  kind: CopilotEntityKind;
  filter: CopilotEntityFilter;
  limit: number;
  database: DbOrTransaction;
};

type FindCopilotEntitiesOfKindInput = Omit<FindCopilotEntitiesInput, "kind">;

type ReadCopilotThreadActionsInput = {
  threadId: string;
  database: DbOrTransaction;
};

type ListAssessmentCommitPageInput = {
  scope: CopilotAssessmentScope;
  /** An opaque offset cursor; null starts at the newest commit. */
  cursor: string | null;
  limit: number;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The `ilike` pattern matching a user query anywhere in a column, taken literally. */
function toContainsPattern(query: string): string {
  return `%${escapeLikePattern(query.trim())}%`;
}

// An assessment is named after its candidate and title, so it matches on either;
// candidates without an account are excluded, as they are on every role candidate surface.
/** A workspace's assessments matching a filter, most recently updated first. */
async function findCopilotAssessments({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL | undefined =
    "ids" in filter
      ? inArray(assessment.id, [...filter.ids])
      : or(
          ilike(user.name, toContainsPattern(filter.query)),
          ilike(roleAssessment.title, toContainsPattern(filter.query)),
        );
  const rows = await database
    .select({
      id: assessment.id,
      candidateName: user.name,
      title: roleAssessment.title,
      updatedAt: assessment.updatedAt,
    })
    .from(assessment)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(
      roleAssessment,
      eq(roleAssessment.id, assessment.roleAssessmentId),
    )
    .where(and(eq(assessment.organizationId, organizationId), match))
    .orderBy(desc(assessment.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.Assessment,
    id: row.id,
    label: row.candidateName,
    sublabel: row.title,
    updatedAt: row.updatedAt,
  }));
}

// Candidate profiles are platform-wide; a workspace only owns the ones it holds a
// role candidate on, so the role candidate is the join that scopes them, deduped across roles.
/** A workspace's candidates matching a filter, most recently touched role candidate first. */
async function findCopilotCandidates({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL =
    "ids" in filter
      ? inArray(candidateProfile.id, [...filter.ids])
      : ilike(user.name, toContainsPattern(filter.query));
  const lastTouchedAt = max(roleCandidate.updatedAt);
  const rows = await database
    .select({
      id: candidateProfile.id,
      name: user.name,
      headline: candidateProfile.headline,
      lastTouchedAt,
    })
    .from(roleCandidate)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, roleCandidate.candidateProfileId),
    )
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(and(eq(roleCandidate.organizationId, organizationId), match))
    .groupBy(candidateProfile.id, user.name, candidateProfile.headline)
    .orderBy(desc(lastTouchedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.Candidate,
    id: row.id,
    label: row.name,
    sublabel: row.headline,
    updatedAt: row.lastTouchedAt ?? new Date(0),
  }));
}

// A role candidate is a candidate in one role, so it is named for the candidate and told
// apart by its role; it matches on the candidate's name.
/** A workspace's role candidates matching a filter, most recently updated first. */
async function findCopilotRoleCandidates({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL =
    "ids" in filter
      ? inArray(roleCandidate.id, [...filter.ids])
      : ilike(user.name, toContainsPattern(filter.query));
  const rows = await database
    .select({
      id: roleCandidate.id,
      candidateName: user.name,
      roleName: role.name,
      updatedAt: roleCandidate.updatedAt,
    })
    .from(roleCandidate)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, roleCandidate.candidateProfileId),
    )
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .where(and(eq(roleCandidate.organizationId, organizationId), match))
    .orderBy(desc(roleCandidate.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.RoleCandidate,
    id: row.id,
    label: row.candidateName,
    sublabel: row.roleName,
    updatedAt: row.updatedAt,
  }));
}

// A role assessment belongs to one role, so it is told apart by its role, the
// way a role candidate is; archived ones still match so a pinned one keeps resolving.
/** A workspace's role assessments matching a filter, most recently updated first. */
async function findCopilotRoleAssessments({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL =
    "ids" in filter
      ? inArray(roleAssessment.id, [...filter.ids])
      : ilike(roleAssessment.title, toContainsPattern(filter.query));
  const rows = await database
    .select({
      id: roleAssessment.id,
      title: roleAssessment.title,
      status: roleAssessment.status,
      roleName: role.name,
      updatedAt: roleAssessment.updatedAt,
    })
    .from(roleAssessment)
    .innerJoin(role, eq(role.id, roleAssessment.roleId))
    .where(and(eq(roleAssessment.organizationId, organizationId), match))
    .orderBy(desc(roleAssessment.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.RoleAssessment,
    id: row.id,
    label: row.title,
    sublabel: `${row.roleName} · ${ROLE_ASSESSMENT_STATUS_LABELS[toRoleAssessmentStatus(row.status)]}`,
    updatedAt: row.updatedAt,
  }));
}

// A corrupt status reads as failed, so a row nobody can interpret is never confirmable.
/** Read a stored copilot action status back as the enum, defaulting to failed. */
function toCopilotActionStatus(value: string): CopilotActionStatus {
  return (
    Object.values(CopilotActionStatus).find((entry) => entry === value) ??
    CopilotActionStatus.Failed
  );
}

/** A workspace's roles matching a filter, most recently updated first. */
async function findCopilotRoles({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL =
    "ids" in filter
      ? inArray(role.id, [...filter.ids])
      : ilike(role.name, toContainsPattern(filter.query));
  const rows = await database
    .select({ id: role.id, name: role.name, updatedAt: role.updatedAt })
    .from(role)
    .where(and(eq(role.organizationId, organizationId), match))
    .orderBy(desc(role.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.Role,
    id: row.id,
    label: row.name,
    sublabel: null,
    updatedAt: row.updatedAt,
  }));
}

// /////////////////////////////////////////////
/* Service — scope guards */
// /////////////////////////////////////////////

// Every assessment tool runs this before touching evidence: the id came from the
// model, so it is proven to be this workspace's on each call, whatever its kind.
/** The assessment's scope, or a model-readable error when the workspace has no such id. */
export async function requireCopilotAssessment({
  organizationId,
  assessmentId,
  database,
}: RequireCopilotAssessmentInput): Promise<CopilotAssessmentScope> {
  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (row === null) {
    throw new CopilotEntityNotFoundError(
      "No assessment with that id exists in this workspace. Use search_workspace to find the right id.",
    );
  }
  return {
    assessmentId: row.id,
    organizationId: row.organizationId,
    status: toAssessmentStatus(row.status),
    disclosureVersion: resolveDisclosureVersion(row.disclosureVersion),
  };
}

/** Refuse a behavioral tool on an assessment taken without behavioral disclosure. */
export function requireBehavioralScope(scope: CopilotAssessmentScope): void {
  if (hasBehavioralDisclosure(scope.disclosureVersion)) return;
  throw new CopilotToolUnavailableError(
    "This assessment was taken without behavioral disclosure (V1), so its prompts, agent sessions and transcripts are not available.",
  );
}

/** Refuse a session tool while the attempt is in progress, since its session isn't frozen yet. */
export function requireCollectedScope(scope: CopilotAssessmentScope): void {
  if (ASSESSMENT_COLLECTED_STATUSES.includes(scope.status)) return;
  throw new CopilotToolUnavailableError(
    CAPTURE_QUERY_UNAVAILABLE_SENTENCES[
      CaptureQueryUnavailableReason.NotSubmitted
    ],
  );
}

// Owners and Admins may read any member's thread but never write to it; everyone
// else sees only their own. A thread they cannot read, or a deleted one, reads as missing.
/** The member's access to a copilot thread, or not-found when they have none. */
export async function resolveCopilotThreadAccess({
  organizationId,
  userId,
  threadId,
  database,
}: ResolveCopilotThreadAccessInput): Promise<CopilotThreadAccess> {
  const membership = await assertOrganizationMember({
    organizationId,
    userId,
    database,
  });
  const [thread] = await database
    .select({ createdByUserId: copilotThread.createdByUserId })
    .from(copilotThread)
    .where(
      and(
        eq(copilotThread.id, threadId),
        eq(copilotThread.organizationId, organizationId),
        isNull(copilotThread.deletedAt),
      ),
    )
    .limit(1);
  if (thread === undefined) throw new CopilotThreadNotFoundError();
  if (thread.createdByUserId === userId) return CopilotThreadAccess.Author;
  if (
    ORGANIZATION_MANAGER_ROLES.includes(toOrganizationRole(membership.role))
  ) {
    return CopilotThreadAccess.Reader;
  }
  throw new CopilotThreadNotFoundError();
}

// /////////////////////////////////////////////
/* Service — entities */
// /////////////////////////////////////////////

/** A workspace's records of one kind matching a name query or an id list. */
export async function findCopilotEntities({
  kind,
  ...input
}: FindCopilotEntitiesInput): Promise<CopilotEntityMatch[]> {
  switch (kind) {
    case CopilotEntityKind.Assessment:
      return findCopilotAssessments(input);
    case CopilotEntityKind.Candidate:
      return findCopilotCandidates(input);
    case CopilotEntityKind.Role:
      return findCopilotRoles(input);
    case CopilotEntityKind.RoleCandidate:
      return findCopilotRoleCandidates(input);
    case CopilotEntityKind.RoleAssessment:
      return findCopilotRoleAssessments(input);
  }
}

// /////////////////////////////////////////////
/* Service — actions */
// /////////////////////////////////////////////

/** A stored copilot action as the card, the reducer and the replay read it. */
export function toCopilotActionView(row: CopilotAction): CopilotActionView {
  return {
    id: row.id,
    callId: row.callId,
    status: toCopilotActionStatus(row.status),
    preview: row.preview,
    outcome: row.outcome,
    errorMessage: row.errorMessage,
    proposedAt: row.proposedAt,
    expiresAt: row.expiresAt,
    decidedAt: row.decidedAt,
  };
}

// Keyed by the tool row, since that is what the card renders under and what the
// replay rewrites; one proposal tool row holds at most one action.
/** Every action proposed on a thread, keyed by the message id of its tool row. */
export async function readCopilotThreadActions({
  threadId,
  database,
}: ReadCopilotThreadActionsInput): Promise<Map<string, CopilotActionView>> {
  const rows = await database
    .select()
    .from(copilotAction)
    .where(eq(copilotAction.threadId, threadId));
  return new Map(rows.map((row) => [row.messageId, toCopilotActionView(row)]));
}

// /////////////////////////////////////////////
/* Service — list commits */
// /////////////////////////////////////////////

// No backing service owns commit rows, so the chat composes the page itself:
// offset-paged newest-first over the assessment's one repository, with the
// stored per-commit flags.
/** One cursor-paged page of an assessment's commits, newest first. */
export async function listAssessmentCommitPage({
  scope: { assessmentId },
  cursor,
  limit,
  database,
}: ListAssessmentCommitPageInput): Promise<CopilotCommitPage> {
  const [repository] = await database
    .select({ id: assessmentRepository.id })
    .from(assessmentRepository)
    .where(eq(assessmentRepository.assessmentId, assessmentId))
    .limit(1);
  if (repository === undefined) {
    return { commits: [], nextCursor: null, totalCount: 0 };
  }

  const offset =
    cursor === null ? 0 : Math.max(0, Number.parseInt(cursor, 10) || 0);

  const [countRow] = await database
    .select({ value: count() })
    .from(assessmentCommit)
    .where(eq(assessmentCommit.assessmentRepositoryId, repository.id));
  const totalCount = countRow?.value ?? 0;

  const rows = await database
    .select({
      sha: assessmentCommit.sha,
      message: assessmentCommit.message,
      authoredAt: assessmentCommit.authoredAt,
      additions: assessmentCommit.additions,
      deletions: assessmentCommit.deletions,
      isCandidateAuthored: assessmentCommit.isCandidateAuthored,
      isBaseline: assessmentCommit.isBaseline,
    })
    .from(assessmentCommit)
    .where(eq(assessmentCommit.assessmentRepositoryId, repository.id))
    .orderBy(desc(assessmentCommit.committedAt), desc(assessmentCommit.sha))
    .limit(limit)
    .offset(offset);

  const consumed = offset + rows.length;
  return {
    commits: rows.map((row) => ({
      key: toEvalEvidenceKey({ kind: EvalEvidenceKind.Commit, sha: row.sha }),
      sha: row.sha,
      summary: toFirstLineSnippet(row.message),
      authoredAt: row.authoredAt.toISOString(),
      additions: row.additions,
      deletions: row.deletions,
      isCandidateAuthored: row.isCandidateAuthored,
      isBaseline: row.isBaseline,
    })),
    nextCursor: consumed < totalCount ? String(consumed) : null,
    totalCount,
  };
}
