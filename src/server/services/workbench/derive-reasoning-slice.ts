import { asc, eq } from "drizzle-orm";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import { buildReasoningSlice } from "@/lib/helpers/workbench/build-reasoning-slice";
import type {
  ReasoningSessionWatermarks,
  ReasoningSlice,
  ReasoningSliceCommit,
  ReasoningSliceEvent,
  ReasoningSliceMessage,
} from "@/lib/types/workbench";
import { type DbOrTransaction } from "@/server/db/client";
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

// The three sources have no shared clock, so a watermark is one bound per source:
// events by receivedAt, transcripts by per-session ordinal, commits by SHA set.
type ReasoningWatermark = {
  throughEventReceivedAt: Date | null;
  sessionWatermarks: ReasoningSessionWatermarks;
  coveredCommitShas: string[];
};

type DeriveReasoningSliceInput = {
  assessmentId: string;
  /** The previous snapshot's bounds, the exclusive lower edge; null on the first run. */
  lower: ReasoningWatermark | null;
  /** The stored upper bounds to re-derive against; null to capture the current maxima. */
  upper: ReasoningWatermark | null;
  /** The prior graph's latest node end, so earlier items are tagged `(late)`. */
  priorLastNodeEndedAt: string | null;
  database: DbOrTransaction;
};

type DeriveReasoningSliceResult = {
  slice: ReasoningSlice;
  /** The resolved bounds: the captured maxima when `upper` was null, else it echoed. */
  upper: ReasoningWatermark;
  events: ReasoningSliceEvent[];
  messages: ReasoningSliceMessage[];
  commits: ReasoningSliceCommit[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One place that loads the raw activity and cuts it to a window, so a claim that
// captures the bounds and a judge that re-derives against them see the same slice.
/** Load an assessment's activity and compact the window between two watermarks into chunks. */
export async function deriveReasoningSlice({
  assessmentId,
  lower,
  upper,
  priorLastNodeEndedAt,
  database,
}: DeriveReasoningSliceInput): Promise<DeriveReasoningSliceResult> {
  const [eventRows, messageRows, commitRows] = await Promise.all([
    database
      .select({
        id: assessmentSessionEvent.id,
        kind: assessmentSessionEvent.kind,
        worktreeId: assessmentSessionEvent.worktreeId,
        agentSessionId: assessmentSessionEvent.agentSessionId,
        payload: assessmentSessionEvent.payload,
        occurredAt: assessmentSessionEvent.occurredAt,
        receivedAt: assessmentSessionEvent.receivedAt,
      })
      .from(assessmentSessionEvent)
      .where(eq(assessmentSessionEvent.assessmentId, assessmentId))
      .orderBy(asc(assessmentSessionEvent.receivedAt)),
    database
      .select({
        agentSessionId: assessmentAgentMessage.agentSessionId,
        ordinal: assessmentAgentMessage.ordinal,
        occurredAt: assessmentAgentMessage.occurredAt,
        entry: assessmentAgentMessage.payload,
      })
      .from(assessmentAgentMessage)
      .innerJoin(
        assessmentAgentSession,
        eq(assessmentAgentSession.id, assessmentAgentMessage.agentSessionId),
      )
      .where(eq(assessmentAgentSession.assessmentId, assessmentId))
      .orderBy(asc(assessmentAgentMessage.ordinal)),
    database
      .select({
        sha: assessmentCommit.sha,
        message: assessmentCommit.message,
        committedAt: assessmentCommit.committedAt,
        isCandidateAuthored: assessmentCommit.isCandidateAuthored,
        isBaseline: assessmentCommit.isBaseline,
        isMergeCommit: assessmentCommit.isMergeCommit,
      })
      .from(assessmentCommit)
      .innerJoin(
        assessmentRepository,
        eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
      )
      .where(eq(assessmentRepository.assessmentId, assessmentId)),
  ]);

  // The one cast: the column type cannot narrow into the per-kind payload union,
  // but ingest validated every row against that same union on the way in.
  const events = eventRows as unknown as ReasoningSliceEvent[];
  const countedCommits = commitRows.filter(isCountedCandidateCommit);

  const lowerShas = new Set(lower?.coveredCommitShas ?? []);
  const resolvedUpper: ReasoningWatermark =
    upper ??
    {
      throughEventReceivedAt: events.reduce<Date | null>(
        (max, event) =>
          max === null || event.receivedAt > max ? event.receivedAt : max,
        lower?.throughEventReceivedAt ?? null,
      ),
      sessionWatermarks: messageRows.reduce<ReasoningSessionWatermarks>(
        (marks, message) => ({
          ...marks,
          [message.agentSessionId]: Math.max(
            marks[message.agentSessionId] ?? 0,
            message.ordinal,
          ),
        }),
        {},
      ),
      coveredCommitShas: [
        ...new Set([...lowerShas, ...countedCommits.map((c) => c.sha)]),
      ],
    };

  const lowerTs = lower?.throughEventReceivedAt ?? null;
  const upperTs = resolvedUpper.throughEventReceivedAt;
  const upperShas = new Set(resolvedUpper.coveredCommitShas);

  const sliceEvents = events.filter(
    (event) =>
      (lowerTs === null || event.receivedAt > lowerTs) &&
      (upperTs === null || event.receivedAt <= upperTs),
  );
  const sliceMessages: ReasoningSliceMessage[] = messageRows.filter(
    (message) =>
      message.ordinal > (lower?.sessionWatermarks[message.agentSessionId] ?? 0) &&
      message.ordinal <=
        (resolvedUpper.sessionWatermarks[message.agentSessionId] ?? 0),
  );
  const sliceCommits: ReasoningSliceCommit[] = countedCommits
    .filter((commit) => upperShas.has(commit.sha) && !lowerShas.has(commit.sha))
    .map(({ sha, message, committedAt }) => ({ sha, message, committedAt }));

  return {
    slice: buildReasoningSlice({
      events: sliceEvents,
      messages: sliceMessages,
      commits: sliceCommits,
      priorLastNodeEndedAt,
    }),
    upper: resolvedUpper,
    events: sliceEvents,
    messages: sliceMessages,
    commits: sliceCommits,
  };
}
