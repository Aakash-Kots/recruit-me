import { and, asc, count, desc, eq, gte, ilike, inArray, lte } from "drizzle-orm";
import {
  AgentTranscriptEntryKind,
  ReasoningEvidenceKind,
} from "@/lib/enums/workbench";
import { RecruiterChatSearchHitKind } from "@/lib/enums/recruiter-chat";
import { toAgentMessageRole } from "@/lib/helpers/workbench/to-agent-message-role";
import {
  parseReasoningEvidenceKey,
  toReasoningEvidenceKey,
} from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { AgentTranscriptEntry, ReasoningNode } from "@/lib/schemas";
import type {
  AssessmentChatCommitPage,
  AssessmentChatEvidenceResolution,
  AssessmentChatSearchHit,
  AssessmentChatSearchResults,
  AssessmentChatTranscriptRow,
  AssessmentChatTranscriptWindow,
} from "@/lib/types/recruiter-chat";
import type {
  WorkbenchPromptView,
  WorkbenchTerminalCommandView,
} from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentCommit,
  assessmentRepository,
  assessmentSessionEvent,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAssessmentCommitPageInput = {
  assessmentId: string;
  /** An opaque offset cursor; null starts at the newest commit. */
  cursor: string | null;
  limit: number;
  database: DbOrTransaction;
};

type LoadAssessmentTranscriptWindowInput = {
  assessmentId: string;
  agentSessionId: string;
  fromOrdinal: number;
  toOrdinal: number;
  maxRows: number;
  database: DbOrTransaction;
};

type ResolveAssessmentEvidenceInput = {
  assessmentId: string;
  keys: string[];
  database: DbOrTransaction;
};

type SearchAssessmentActivityInput = {
  assessmentId: string;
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
/* Service — list commits */
// /////////////////////////////////////////////

// No backing service owns commit rows, so the chat composes the page itself:
// offset-paged newest-first over the assessment's one repository, with truthful
// per-commit flags rather than a derived "pushed from workbench" the schema lacks.
/** One cursor-paged page of an assessment's commits, newest first. */
export async function listAssessmentCommitPage({
  assessmentId,
  cursor,
  limit,
  database,
}: ListAssessmentCommitPageInput): Promise<AssessmentChatCommitPage> {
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
  assessmentId,
  agentSessionId,
  fromOrdinal,
  toOrdinal,
  maxRows,
  database,
}: LoadAssessmentTranscriptWindowInput): Promise<AssessmentChatTranscriptWindow> {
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

  const windowRows: AssessmentChatTranscriptRow[] = kept.map((row) => ({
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
  assessmentId,
  keys,
  database,
}: ResolveAssessmentEvidenceInput): Promise<AssessmentChatEvidenceResolution[]> {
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
  assessmentId,
  query,
  limit,
  prompts,
  reasoningNodes,
  terminalCommands,
  database,
}: SearchAssessmentActivityInput): Promise<AssessmentChatSearchResults> {
  const lowerQuery = query.toLowerCase();

  const promptHits: AssessmentChatSearchHit[] = prompts
    .filter((prompt) => matches(prompt.text, lowerQuery))
    .map((prompt) => ({
      key: toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.SessionEvent,
        eventId: prompt.sessionEventId,
      }),
      kind: RecruiterChatSearchHitKind.Prompt,
      snippet: clip(prompt.text),
    }));

  const reasoningHits: AssessmentChatSearchHit[] = reasoningNodes
    .filter(
      (node) =>
        matches(node.title, lowerQuery) || matches(node.summary, lowerQuery),
    )
    .map((node) => ({
      key: node.id,
      kind: RecruiterChatSearchHitKind.ReasoningNode,
      snippet: clip(`${node.title} — ${node.summary}`),
    }));

  const commandHits: AssessmentChatSearchHit[] = terminalCommands
    .filter((command) => matches(command.command, lowerQuery))
    .map((command) => ({
      key: toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.SessionEvent,
        eventId: command.id,
      }),
      kind: RecruiterChatSearchHitKind.TerminalCommand,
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
}: SearchCommitMessagesInput): Promise<AssessmentChatSearchHit[]> {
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
    kind: RecruiterChatSearchHitKind.Commit,
    snippet: firstLine(row.message),
  }));
}
