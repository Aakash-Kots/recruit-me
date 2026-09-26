import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  max,
  or,
  type SQL,
} from "drizzle-orm";
import { ASSESSMENT_BRIEF_STATUS_LABELS } from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AgentTranscriptEntryKind,
  ReasoningEvidenceKind,
} from "@/lib/enums/workbench";
import {
  CopilotActionStatus,
  CopilotEntityKind,
  CopilotSearchHitKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import {
  CopilotEntityNotFoundError,
  CopilotThreadNotFoundError,
  CopilotToolUnavailableError,
} from "@/lib/errors/copilot";
import { hasBehavioralDisclosure } from "@/lib/helpers/assessments/has-behavioral-disclosure";
import { toAssessmentBriefStatus } from "@/lib/helpers/assessments/to-assessment-brief-status";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { escapeLikePattern } from "@/lib/helpers/common/escape-like-pattern";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import { toAgentMessageRole } from "@/lib/helpers/workbench/to-agent-message-role";
import {
  parseReasoningEvidenceKey,
  toReasoningEvidenceKey,
} from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type {
  AgentTranscriptEntry,
  CopilotActionView,
  ReasoningNode,
} from "@/lib/schemas";
import type {
  CopilotAssessmentScope,
  CopilotCommitPage,
  CopilotEntityMatch,
  CopilotEvidenceResolution,
  CopilotSearchHit,
  CopilotSearchResults,
  CopilotTranscriptRow,
  CopilotTranscriptWindow,
} from "@/lib/types/copilot";
import type {
  WorkbenchPromptView,
  WorkbenchTerminalCommandView,
} from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentBrief,
  assessmentCommit,
  assessmentRepository,
  assessmentSessionEvent,
  candidateProfile,
  copilotAction,
  copilotThread,
  lead,
  role,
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
type CopilotEntityFilter =
  | { ids: readonly string[] }
  | { query: string };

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

type LoadAssessmentTranscriptWindowInput = {
  scope: CopilotAssessmentScope;
  agentSessionId: string;
  fromOrdinal: number;
  toOrdinal: number;
  maxRows: number;
  database: DbOrTransaction;
};

type ResolveAssessmentEvidenceInput = {
  scope: CopilotAssessmentScope;
  keys: string[];
  database: DbOrTransaction;
};

type SearchAssessmentActivityInput = {
  scope: CopilotAssessmentScope;
  query: string;
  limit: number;
  /** The disclosed prompts, already loaded so their text never re-reads jsonb here. */
  prompts: readonly WorkbenchPromptView[];
  /** The latest snapshot's reasoning nodes, searched by title and summary. */
  reasoningNodes: readonly ReasoningNode[];
  /** One page of terminal commands, whose text lives in event jsonb upstream. */
  terminalCommands: readonly WorkbenchTerminalCommandView[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A single collapsed transcript or search line stays legible to the model without
// spending its window on one row, so every rendered snippet is clipped to this.
const SNIPPET_MAX_CHARS = 240;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The `ilike` pattern matching a user query anywhere in a column, taken literally. */
function toContainsPattern(query: string): string {
  return `%${escapeLikePattern(query.trim())}%`;
}

// An assessment is named after its candidate and brief, so it matches on either;
// candidates without an account are excluded, as they are on every lead surface.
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
          ilike(assessmentBrief.title, toContainsPattern(filter.query)),
        );
  const rows = await database
    .select({
      id: assessment.id,
      candidateName: user.name,
      briefTitle: assessmentBrief.title,
      updatedAt: assessment.updatedAt,
    })
    .from(assessment)
    .innerJoin(candidateProfile, eq(candidateProfile.id, assessment.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, assessment.briefId))
    .where(and(eq(assessment.organizationId, organizationId), match))
    .orderBy(desc(assessment.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.Assessment,
    id: row.id,
    label: row.candidateName,
    sublabel: row.briefTitle,
    updatedAt: row.updatedAt,
  }));
}

// Candidate profiles are platform-wide; a workspace only owns the ones it holds a
// lead on, so the lead is the join that scopes them, deduped across roles.
/** A workspace's candidates matching a filter, most recently touched lead first. */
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
  const lastTouchedAt = max(lead.updatedAt);
  const rows = await database
    .select({
      id: candidateProfile.id,
      name: user.name,
      headline: candidateProfile.headline,
      lastTouchedAt,
    })
    .from(lead)
    .innerJoin(candidateProfile, eq(candidateProfile.id, lead.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(and(eq(lead.organizationId, organizationId), match))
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

// A lead is a candidate in one role, so it is named for the candidate and told
// apart by its role; it matches on the candidate's name.
/** A workspace's leads matching a filter, most recently updated first. */
async function findCopilotLeads({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL =
    "ids" in filter
      ? inArray(lead.id, [...filter.ids])
      : ilike(user.name, toContainsPattern(filter.query));
  const rows = await database
    .select({
      id: lead.id,
      candidateName: user.name,
      roleName: role.name,
      updatedAt: lead.updatedAt,
    })
    .from(lead)
    .innerJoin(candidateProfile, eq(candidateProfile.id, lead.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(role, eq(role.id, lead.roleId))
    .where(and(eq(lead.organizationId, organizationId), match))
    .orderBy(desc(lead.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.Lead,
    id: row.id,
    label: row.candidateName,
    sublabel: row.roleName,
    updatedAt: row.updatedAt,
  }));
}

/** A workspace's assessment briefs matching a filter, most recently updated first. */
async function findCopilotBriefs({
  organizationId,
  filter,
  limit,
  database,
}: FindCopilotEntitiesOfKindInput): Promise<CopilotEntityMatch[]> {
  const match: SQL =
    "ids" in filter
      ? inArray(assessmentBrief.id, [...filter.ids])
      : ilike(assessmentBrief.title, toContainsPattern(filter.query));
  const rows = await database
    .select({
      id: assessmentBrief.id,
      title: assessmentBrief.title,
      status: assessmentBrief.status,
      updatedAt: assessmentBrief.updatedAt,
    })
    .from(assessmentBrief)
    .where(and(eq(assessmentBrief.organizationId, organizationId), match))
    .orderBy(desc(assessmentBrief.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    kind: CopilotEntityKind.Brief,
    id: row.id,
    label: row.title,
    sublabel: ASSESSMENT_BRIEF_STATUS_LABELS[toAssessmentBriefStatus(row.status)],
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

/** Clip a string to a bounded snippet, marking where text was dropped. */
function clip(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length <= SNIPPET_MAX_CHARS
    ? collapsed
    : `${collapsed.slice(0, SNIPPET_MAX_CHARS)}…`;
}

/** The first line of a commit message, clipped for a one-line summary. */
function firstLine(message: string): string {
  return clip(message.split("\n", 1)[0] ?? "");
}

// Edit bodies and non-error tool output are dropped: the recruiter reads what
// happened and why, and can resolve the row's key for the full record if needed.
/** Collapse one transcript entry to a single descriptive line. */
function renderTranscriptEntry(entry: AgentTranscriptEntry): string {
  switch (entry.kind) {
    case AgentTranscriptEntryKind.UserPrompt:
      return `user: ${clip(entry.text)}`;
    case AgentTranscriptEntryKind.AssistantText:
      return `assistant: ${clip(entry.text)}`;
    case AgentTranscriptEntryKind.ToolUse:
      return `tool call: ${entry.toolName}`;
    case AgentTranscriptEntryKind.ToolResult:
      return entry.isError
        ? `tool error: ${clip(entry.output.text)}`
        : "tool result: ok";
    case AgentTranscriptEntryKind.TurnResult:
      return `turn ${entry.outcome}`;
    case AgentTranscriptEntryKind.SystemNote:
      return `note: ${entry.note}`;
  }
}

/** Does a haystack contain the already-lowercased query, case-insensitively? */
function matches(haystack: string, lowerQuery: string): boolean {
  return haystack.toLowerCase().includes(lowerQuery);
}

// /////////////////////////////////////////////
/* Service — scope guards */
// /////////////////////////////////////////////

// Every assessment tool runs this before touching evidence: the id came from the
// model, so it is proven to be this workspace's on each call, whatever its environment.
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
    environment: toAssessmentEnvironment(row.environment),
    status: toAssessmentStatus(row.status),
    disclosureVersion: resolveDisclosureVersion(row.disclosureVersion),
  };
}

/** Refuse a behavioral tool on an assessment taken without behavioral disclosure. */
export function requireBehavioralScope(scope: CopilotAssessmentScope): void {
  if (hasBehavioralDisclosure(scope.disclosureVersion)) return;
  throw new CopilotToolUnavailableError(
    "This assessment was taken without behavioral disclosure (V1), so its prompts, agent sessions, transcripts and reasoning are not available.",
  );
}

// Owners and Admins may read any member's thread but never write to it; everyone
// else sees only their own, and a thread they cannot read reads as missing.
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
      ),
    )
    .limit(1);
  if (thread === undefined) throw new CopilotThreadNotFoundError();
  if (thread.createdByUserId === userId) return CopilotThreadAccess.Author;
  if (ORGANIZATION_MANAGER_ROLES.includes(toOrganizationRole(membership.role))) {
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
    case CopilotEntityKind.Lead:
      return findCopilotLeads(input);
    case CopilotEntityKind.Brief:
      return findCopilotBriefs(input);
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
// offset-paged newest-first over the assessment's one repository, with truthful
// per-commit flags rather than a derived "pushed from workbench" the schema lacks.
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

  const offset = cursor === null ? 0 : Math.max(0, Number.parseInt(cursor, 10) || 0);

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
      key: toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.Commit,
        sha: row.sha,
      }),
      sha: row.sha,
      summary: firstLine(row.message),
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

// /////////////////////////////////////////////
/* Service — transcript window */
// /////////////////////////////////////////////

// The model supplies the session id, so membership is re-checked against the
// assessment before any row is read: a window can never span another assessment.
/** A bounded, compacted window of one agent session's transcript. */
export async function loadAssessmentTranscriptWindow({
  scope: { assessmentId },
  agentSessionId,
  fromOrdinal,
  toOrdinal,
  maxRows,
  database,
}: LoadAssessmentTranscriptWindowInput): Promise<CopilotTranscriptWindow> {
  const [session] = await database
    .select({ id: assessmentAgentSession.id })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.id, agentSessionId),
        eq(assessmentAgentSession.assessmentId, assessmentId),
      ),
    )
    .limit(1);
  if (session === undefined) return { rows: [], clampedToLimit: false };

  const low = Math.min(fromOrdinal, toOrdinal);
  const high = Math.max(fromOrdinal, toOrdinal);

  // One row over the cap so a fully consumed window can be told from a clamped one.
  const rows = await database
    .select({
      ordinal: assessmentAgentMessage.ordinal,
      role: assessmentAgentMessage.role,
      occurredAt: assessmentAgentMessage.occurredAt,
      payload: assessmentAgentMessage.payload,
    })
    .from(assessmentAgentMessage)
    .where(
      and(
        eq(assessmentAgentMessage.agentSessionId, agentSessionId),
        gte(assessmentAgentMessage.ordinal, low),
        lte(assessmentAgentMessage.ordinal, high),
      ),
    )
    .orderBy(asc(assessmentAgentMessage.ordinal))
    .limit(maxRows + 1);

  const clampedToLimit = rows.length > maxRows;
  const kept = clampedToLimit ? rows.slice(0, maxRows) : rows;

  const windowRows: CopilotTranscriptRow[] = kept.map((row) => ({
    key: toReasoningEvidenceKey({
      kind: ReasoningEvidenceKind.AgentMessage,
      agentSessionId,
      ordinal: row.ordinal,
    }),
    ordinal: row.ordinal,
    role: toAgentMessageRole(row.role),
    occurredAt: row.occurredAt.toISOString(),
    text: renderTranscriptEntry(row.payload),
  }));

  return { rows: windowRows, clampedToLimit };
}

// /////////////////////////////////////////////
/* Service — resolve evidence */
// /////////////////////////////////////////////

/** Resolve a batch of evidence keys to compact one-line summaries. */
export async function resolveAssessmentEvidence({
  scope: { assessmentId },
  keys,
  database,
}: ResolveAssessmentEvidenceInput): Promise<CopilotEvidenceResolution[]> {
  const parsed = keys.map((key) => ({
    key,
    ref: parseReasoningEvidenceKey(key),
  }));

  const eventIds = parsed.flatMap(({ ref }) =>
    ref?.kind === ReasoningEvidenceKind.SessionEvent ? [ref.eventId] : [],
  );
  const shas = parsed.flatMap(({ ref }) =>
    ref?.kind === ReasoningEvidenceKind.Commit ? [ref.sha] : [],
  );
  const messageRefs = parsed.flatMap(({ ref }) =>
    ref?.kind === ReasoningEvidenceKind.AgentMessage
      ? [{ agentSessionId: ref.agentSessionId, ordinal: ref.ordinal }]
      : [],
  );

  const [events, commits, messages] = await Promise.all([
    resolveEventSummaries({ assessmentId, eventIds, database }),
    resolveCommitSummaries({ assessmentId, shas, database }),
    resolveMessageSummaries({ assessmentId, messageRefs, database }),
  ]);

  return parsed.map(({ key, ref }) => {
    if (ref === null) return { key, found: false, summary: null };
    const summary =
      ref.kind === ReasoningEvidenceKind.SessionEvent
        ? (events.get(ref.eventId) ?? null)
        : ref.kind === ReasoningEvidenceKind.Commit
          ? (commits.get(ref.sha) ?? null)
          : (messages.get(`${ref.agentSessionId}#${ref.ordinal}`) ?? null);
    return { key, found: summary !== null, summary };
  });
}

// /////////////////////////////////////////////
/* Helpers — evidence lookups */
// /////////////////////////////////////////////

type ResolveEventSummariesInput = {
  assessmentId: string;
  eventIds: string[];
  database: DbOrTransaction;
};

/** Map each session-event id that belongs to the assessment to a one-line summary. */
async function resolveEventSummaries({
  assessmentId,
  eventIds,
  database,
}: ResolveEventSummariesInput): Promise<Map<string, string>> {
  if (eventIds.length === 0) return new Map();
  const rows = await database
    .select({
      id: assessmentSessionEvent.id,
      kind: assessmentSessionEvent.kind,
      occurredAt: assessmentSessionEvent.occurredAt,
    })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        inArray(assessmentSessionEvent.id, eventIds),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.id,
      `${row.kind} event at ${row.occurredAt.toISOString()}`,
    ]),
  );
}

type ResolveCommitSummariesInput = {
  assessmentId: string;
  shas: string[];
  database: DbOrTransaction;
};

/** Map each commit sha under the assessment's repository to a one-line summary. */
async function resolveCommitSummaries({
  assessmentId,
  shas,
  database,
}: ResolveCommitSummariesInput): Promise<Map<string, string>> {
  if (shas.length === 0) return new Map();
  const rows = await database
    .select({
      sha: assessmentCommit.sha,
      message: assessmentCommit.message,
      authoredAt: assessmentCommit.authoredAt,
    })
    .from(assessmentCommit)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
    )
    .where(
      and(
        eq(assessmentRepository.assessmentId, assessmentId),
        inArray(assessmentCommit.sha, shas),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.sha,
      `commit ${row.sha.slice(0, 7)}: ${firstLine(row.message)}`,
    ]),
  );
}

type ResolveMessageSummariesInput = {
  assessmentId: string;
  messageRefs: { agentSessionId: string; ordinal: number }[];
  database: DbOrTransaction;
};

// The session join is the authorization: only messages whose session belongs to
// this assessment resolve, so a crafted `M:` key cannot read another's transcript.
/** Map each `sessionId#ordinal` under the assessment to a compacted transcript line. */
async function resolveMessageSummaries({
  assessmentId,
  messageRefs,
  database,
}: ResolveMessageSummariesInput): Promise<Map<string, string>> {
  if (messageRefs.length === 0) return new Map();
  const sessionIds = [...new Set(messageRefs.map((ref) => ref.agentSessionId))];
  const ordinals = [...new Set(messageRefs.map((ref) => ref.ordinal))];

  const rows = await database
    .select({
      agentSessionId: assessmentAgentMessage.agentSessionId,
      ordinal: assessmentAgentMessage.ordinal,
      payload: assessmentAgentMessage.payload,
    })
    .from(assessmentAgentMessage)
    .innerJoin(
      assessmentAgentSession,
      eq(assessmentAgentSession.id, assessmentAgentMessage.agentSessionId),
    )
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        inArray(assessmentAgentMessage.agentSessionId, sessionIds),
        inArray(assessmentAgentMessage.ordinal, ordinals),
      ),
    );

  return new Map(
    rows.map((row) => [
      `${row.agentSessionId}#${row.ordinal}`,
      renderTranscriptEntry(row.payload),
    ]),
  );
}

// /////////////////////////////////////////////
/* Service — search activity */
// /////////////////////////////////////////////

// Commit messages are a text column, so they are searched with `ILIKE` here;
// prompts, terminal commands, and reasoning nodes live in jsonb or a snapshot and
// are handed in already loaded, so this never runs a query over jsonb.
/** Case-insensitive search across an assessment's commits, prompts, commands, and reasoning. */
export async function searchAssessmentActivity({
  scope: { assessmentId },
  query,
  limit,
  prompts,
  reasoningNodes,
  terminalCommands,
  database,
}: SearchAssessmentActivityInput): Promise<CopilotSearchResults> {
  const lowerQuery = query.toLowerCase();

  const promptHits: CopilotSearchHit[] = prompts
    .filter((prompt) => matches(prompt.text, lowerQuery))
    .map((prompt) => ({
      key: toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.SessionEvent,
        eventId: prompt.sessionEventId,
      }),
      kind: CopilotSearchHitKind.Prompt,
      snippet: clip(prompt.text),
    }));

  const reasoningHits: CopilotSearchHit[] = reasoningNodes
    .filter(
      (node) =>
        matches(node.title, lowerQuery) || matches(node.summary, lowerQuery),
    )
    .map((node) => ({
      key: node.id,
      kind: CopilotSearchHitKind.ReasoningNode,
      snippet: clip(`${node.title} — ${node.summary}`),
    }));

  const commandHits: CopilotSearchHit[] = terminalCommands
    .filter((command) => matches(command.command, lowerQuery))
    .map((command) => ({
      key: toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.SessionEvent,
        eventId: command.id,
      }),
      kind: CopilotSearchHitKind.TerminalCommand,
      snippet: clip(command.command),
    }));

  const commitHits = await searchCommitMessages({
    assessmentId,
    lowerQuery,
    limit,
    database,
  });

  const hits = [
    ...promptHits,
    ...commitHits,
    ...commandHits,
    ...reasoningHits,
  ].slice(0, limit);
  return { hits };
}

type SearchCommitMessagesInput = {
  assessmentId: string;
  lowerQuery: string;
  limit: number;
  database: DbOrTransaction;
};

/** Search commit messages under the assessment's repository, newest first. */
async function searchCommitMessages({
  assessmentId,
  lowerQuery,
  limit,
  database,
}: SearchCommitMessagesInput): Promise<CopilotSearchHit[]> {
  const rows = await database
    .select({
      sha: assessmentCommit.sha,
      message: assessmentCommit.message,
    })
    .from(assessmentCommit)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
    )
    .where(
      and(
        eq(assessmentRepository.assessmentId, assessmentId),
        ilike(assessmentCommit.message, `%${lowerQuery}%`),
      ),
    )
    .orderBy(desc(assessmentCommit.committedAt))
    .limit(limit);

  return rows.map((row) => ({
    key: toReasoningEvidenceKey({
      kind: ReasoningEvidenceKind.Commit,
      sha: row.sha,
    }),
    kind: CopilotSearchHitKind.Commit,
    snippet: firstLine(row.message),
  }));
}
