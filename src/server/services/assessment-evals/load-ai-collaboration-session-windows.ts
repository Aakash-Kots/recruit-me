import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { AgentTranscriptEntryKind } from "@/lib/enums/workbench";
import { renderAiCollaborationSessionWindows } from "@/lib/helpers/assessment-evals/render-ai-collaboration-session-windows";
import { toRecordedBefore } from "@/lib/helpers/assessment-evals/to-reasoning-window-range";
import type {
  AiCollaborationSessionWatermark,
  AiCollaborationSessionWindows,
} from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession } from "@/server/db/schema";
import {
  readAiCollaborationMessages,
  readAiCollaborationSessionEvents,
  readAiCollaborationWorktreeEvents,
} from "@/server/services/assessment-evals/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAiCollaborationSessionWindowsInput = {
  assessmentId: string;
  agentSessionId: string;
  /** The watermark the windows were listed under; nothing recorded after it is read. */
  watermark?: AiCollaborationSessionWatermark;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Worktree events across the session's span are how a candidate checks the agent's
// work. Digest steps read under the returned watermark, so late rows can't shift a window.
/** Load one agent session's activity as full-detail windows, with their bounds and watermark. */
export async function loadAiCollaborationSessionWindows({
  assessmentId,
  agentSessionId,
  watermark,
  database = db,
}: LoadAiCollaborationSessionWindowsInput): Promise<AiCollaborationSessionWindows> {
  const [session] = await database
    .select({ worktreeId: assessmentAgentSession.worktreeId })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.id, agentSessionId),
        eq(assessmentAgentSession.assessmentId, assessmentId),
      ),
    )
    .limit(1);
  if (session === undefined) {
    throw new NotFoundError(`Agent session ${agentSessionId} not found`);
  }

  const filter = {
    occurredFrom: null,
    occurredBefore: null,
    recordedBefore: watermark === undefined ? null : toRecordedBefore(watermark),
  };
  const [messages, sessionEvents] = await Promise.all([
    readAiCollaborationMessages({ agentSessionId, ...filter, database }),
    readAiCollaborationSessionEvents({ assessmentId, agentSessionId, ...filter, database }),
  ]);

  const sessionTimes = [
    ...messages.map((message) => message.occurredAt.getTime()),
    ...sessionEvents.map((event) => event.occurredAt.getTime()),
  ];
  if (sessionTimes.length === 0) {
    return { windows: [], omittedWindowCount: 0, bounds: [], watermark: null };
  }
  // Reduced rather than spread into Math.min, which a long session would overflow.
  const spanStart = sessionTimes.reduce((earliest, time) => Math.min(earliest, time));
  const spanEnd = sessionTimes.reduce((latest, time) => Math.max(latest, time));

  const worktreeEvents = await readAiCollaborationWorktreeEvents({
    assessmentId,
    worktreeId: session.worktreeId,
    spanStart: new Date(spanStart),
    spanEnd: new Date(spanEnd),
    ...filter,
    database,
  });
  const events = [...sessionEvents, ...worktreeEvents];

  const recordedThrough = [
    ...messages.map((message) => message.createdAt.getTime()),
    ...events.map((event) => event.receivedAt.getTime()),
  ].reduce((latest, time) => Math.max(latest, time));
  return {
    ...renderAiCollaborationSessionWindows({ events, messages }),
    watermark: {
      worktreeId: session.worktreeId,
      spanStartAt: new Date(spanStart).toISOString(),
      spanEndAt: new Date(spanEnd).toISOString(),
      recordedThroughAt: new Date(recordedThrough).toISOString(),
      hasTranscriptToolCalls: messages.some(
        ({ entry }) => entry.kind === AgentTranscriptEntryKind.ToolUse,
      ),
    },
  };
}
