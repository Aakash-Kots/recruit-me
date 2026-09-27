import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { AgentTranscriptEntryKind } from "@/lib/enums/workbench";
import { renderReasoningWindow } from "@/lib/helpers/assessment-evals/render-reasoning-window";
import { toReasoningWindowRange } from "@/lib/helpers/assessment-evals/to-reasoning-window-range";
import type {
  AiCollaborationSessionWatermark,
  AiCollaborationWindowBounds,
  ReasoningWindow,
} from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentMessage } from "@/server/db/schema";
import {
  readAiCollaborationMessages,
  readAiCollaborationSessionEvents,
  readAiCollaborationWorktreeEvents,
} from "@/server/services/assessment-evals/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAiCollaborationWindowInput = {
  assessmentId: string;
  agentSessionId: string;
  watermark: AiCollaborationSessionWatermark;
  bounds: AiCollaborationWindowBounds;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A tool call's result can land after the window ends, so results are read by the
// ids of the calls in range. Null when the render no longer matches the bounds.
/** Render one window of a session from its bounds, reading only the rows it covers. */
export async function loadAiCollaborationWindow({
  assessmentId,
  agentSessionId,
  watermark,
  bounds,
  database = db,
}: LoadAiCollaborationWindowInput): Promise<ReasoningWindow | null> {
  const range = toReasoningWindowRange({ watermark, bounds });
  const filter = {
    occurredFrom: range.from,
    occurredBefore: range.to,
    recordedBefore: range.recordedBefore,
  };
  const [rangeMessages, sessionEvents, worktreeEvents] = await Promise.all([
    readAiCollaborationMessages({ agentSessionId, ...filter, database }),
    readAiCollaborationSessionEvents({ assessmentId, agentSessionId, ...filter, database }),
    readAiCollaborationWorktreeEvents({
      assessmentId,
      worktreeId: watermark.worktreeId,
      spanStart: range.spanStart,
      spanEnd: range.spanEnd,
      ...filter,
      database,
    }),
  ]);

  const toolUseIds = rangeMessages.flatMap(({ entry }) =>
    entry.kind === AgentTranscriptEntryKind.ToolUse ? [entry.toolUseId] : [],
  );
  const toolResults =
    toolUseIds.length === 0
      ? []
      : await database
          .select({
            agentSessionId: assessmentAgentMessage.agentSessionId,
            ordinal: assessmentAgentMessage.ordinal,
            occurredAt: assessmentAgentMessage.occurredAt,
            entry: assessmentAgentMessage.payload,
          })
          .from(assessmentAgentMessage)
          .where(
            and(
              eq(assessmentAgentMessage.agentSessionId, agentSessionId),
              eq(sql`${assessmentAgentMessage.payload}->>'kind'`, AgentTranscriptEntryKind.ToolResult),
              inArray(sql`${assessmentAgentMessage.payload}->>'toolUseId'`, toolUseIds),
              lt(assessmentAgentMessage.createdAt, range.recordedBefore),
            ),
          )
          .orderBy(asc(assessmentAgentMessage.ordinal));

  // In ordinal order as the full load reads them, so a repeated result resolves the same way.
  const rangeOrdinals = new Set(rangeMessages.map((message) => message.ordinal));
  const messages = [
    ...rangeMessages,
    ...toolResults.filter((result) => !rangeOrdinals.has(result.ordinal)),
  ].toSorted((left, right) => left.ordinal - right.ordinal);

  return renderReasoningWindow({
    agentSessionId,
    events: [...sessionEvents, ...worktreeEvents],
    messages,
    watermark,
    bounds,
  });
}
