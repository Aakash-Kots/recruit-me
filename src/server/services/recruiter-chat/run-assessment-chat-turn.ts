import { and, asc, eq, max } from "drizzle-orm";
import { APIUserAbortError } from "openai";
import {
  MODEL_RECRUITER_ASSESSMENT_CHAT,
  MODEL_RECRUITER_ASSESSMENT_CHAT_FALLBACKS,
} from "@/lib/constants/models";
import {
  RECRUITER_CHAT_MAX_TOOL_TURNS,
  RECRUITER_CHAT_PROTOCOL_VERSION,
  RECRUITER_CHAT_TIMEOUT_MS,
  RECRUITER_CHAT_TOOL_RESULT_MAX_CHARS,
} from "@/lib/constants/recruiter-chat";
import { LlmCallStage, ToolCompletionEventKind } from "@/lib/enums/ai";
import {
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
  RecruiterChatServerFrameKind,
} from "@/lib/enums/recruiter-chat";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { buildAssessmentChatMessages } from "@/lib/helpers/recruiter-chat/build-assessment-chat-messages";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import type { AssessmentChatServerFrame } from "@/lib/schemas";
import type { AssessmentChatHistoryMessage } from "@/lib/types/recruiter-chat";
import { runToolCompletion } from "@/server/ai/tool-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentChatMessage, assessmentChatThread } from "@/server/db/schema";
import { buildAssessmentTools } from "@/server/services/recruiter-chat/build-assessment-tools";
import { findWorkbenchAssessmentForOrganization } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `nextSeq` is the hub's per-thread replay clock: run-turn stamps every frame it
// yields with it, so the hub only has to ring-buffer and fan out.
type RunAssessmentChatTurnInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  threadId: string;
  userText: string;
  nextSeq: () => number;
  signal: AbortSignal;
  database?: DbOrTransaction;
};

// One model round's assistant row: the prose and reasoning it has streamed so far.
type ChatSegment = {
  ordinal: number;
  text: string;
  reasoning: string;
};

type SettleSegmentInput = {
  database: DbOrTransaction;
  threadId: string;
  segment: ChatSegment;
  status: AssessmentChatMessageStatus;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string; coerce it to the enum so the
// message builder's role and status comparisons hold, defaulting conservatively.
/** Read a stored chat role back as the enum, defaulting to assistant. */
function toChatRole(value: string): AssessmentChatMessageRole {
  return (
    Object.values(AssessmentChatMessageRole).find((entry) => entry === value) ??
    AssessmentChatMessageRole.Assistant
  );
}

/** Read a stored chat status back as the enum, defaulting to completed. */
function toChatStatus(value: string): AssessmentChatMessageStatus {
  return (
    Object.values(AssessmentChatMessageStatus).find(
      (entry) => entry === value,
    ) ?? AssessmentChatMessageStatus.Completed
  );
}

/** Close a round's assistant row with its final status, text and reasoning. */
async function settleSegment({
  database,
  threadId,
  segment,
  status,
}: SettleSegmentInput): Promise<void> {
  await database
    .update(assessmentChatMessage)
    .set({
      status,
      payload: {
        kind: AssessmentChatMessagePayloadKind.Text,
        text: segment.text,
        reasoning: segment.reasoning,
      },
    })
    .where(
      and(
        eq(assessmentChatMessage.threadId, threadId),
        eq(assessmentChatMessage.ordinal, segment.ordinal),
      ),
    );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Persist the recruiter's message, run the tool loop, and yield the wire frames
 * for one chat turn, writing every row so a reload never re-runs a tool.
 */
export async function* runAssessmentChatTurn({
  organizationId,
  actorUserId,
  assessmentId,
  threadId,
  userText,
  nextSeq,
  signal,
  database = db,
}: RunAssessmentChatTurnInput): AsyncGenerator<AssessmentChatServerFrame> {
  const assessment = await findWorkbenchAssessmentForOrganization({
    organizationId,
    actorUserId,
    assessmentId,
    database,
  });
  const assessmentStatus = toAssessmentStatus(assessment.status);
  const disclosureVersion = resolveDisclosureVersion(
    assessment.disclosureVersion,
  );

  // User row at max + 1 and the first round's assistant row at max + 2 (streaming),
  // so a reload mid-turn shows it in flight. Each later round and each tool call
  // takes the next ordinal in arrival order, so prose and tools interleave on replay.
  const [{ value: currentMax } = { value: null }] = await database
    .select({ value: max(assessmentChatMessage.ordinal) })
    .from(assessmentChatMessage)
    .where(eq(assessmentChatMessage.threadId, threadId));
  const userOrdinal = (currentMax ?? -1) + 1;
  const assistantOrdinal = userOrdinal + 1;

  await database.transaction(async (tx) => {
    await tx.insert(assessmentChatMessage).values([
      {
        threadId,
        ordinal: userOrdinal,
        role: AssessmentChatMessageRole.User,
        status: AssessmentChatMessageStatus.Completed,
        payload: { kind: AssessmentChatMessagePayloadKind.Text, text: userText },
      },
      {
        threadId,
        ordinal: assistantOrdinal,
        role: AssessmentChatMessageRole.Assistant,
        status: AssessmentChatMessageStatus.Streaming,
        payload: { kind: AssessmentChatMessagePayloadKind.Text, text: "" },
      },
    ]);
    // The first message names the freshly-created, placeholder-titled thread.
    const titlePatch =
      userOrdinal === 0 ? { title: deriveSessionTitle(userText) } : {};
    await tx
      .update(assessmentChatThread)
      .set({ lastMessageAt: new Date(), ...titlePatch })
      .where(eq(assessmentChatThread.id, threadId));
  });

  const historyRows = await database
    .select({
      ordinal: assessmentChatMessage.ordinal,
      role: assessmentChatMessage.role,
      status: assessmentChatMessage.status,
      payload: assessmentChatMessage.payload,
    })
    .from(assessmentChatMessage)
    .where(eq(assessmentChatMessage.threadId, threadId))
    .orderBy(asc(assessmentChatMessage.ordinal));
  const history = historyRows.map<AssessmentChatHistoryMessage>((row) => ({
    ordinal: row.ordinal,
    role: toChatRole(row.role),
    status: toChatStatus(row.status),
    payload: row.payload,
  }));

  const tools = buildAssessmentTools({
    organizationId,
    actorUserId,
    assessmentId,
    assessmentStatus,
    disclosureVersion,
    database,
  });

  const callOrdinals = new Map<string, number>();
  let nextOrdinal = assistantOrdinal + 1;
  let segment: ChatSegment = { ordinal: assistantOrdinal, text: "", reasoning: "" };

  try {
    for await (const event of runToolCompletion({
      models: [
        MODEL_RECRUITER_ASSESSMENT_CHAT,
        ...MODEL_RECRUITER_ASSESSMENT_CHAT_FALLBACKS,
      ],
      messages: buildAssessmentChatMessages({ history }),
      tools,
      stage: LlmCallStage.RecruiterAssessmentChat,
      maxToolTurns: RECRUITER_CHAT_MAX_TOOL_TURNS,
      toolResultMaxChars: RECRUITER_CHAT_TOOL_RESULT_MAX_CHARS,
      timeoutMs: RECRUITER_CHAT_TIMEOUT_MS,
      signal,
    })) {
      switch (event.kind) {
        case ToolCompletionEventKind.Delta: {
          segment = { ...segment, text: segment.text + event.text };
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.Delta,
            ordinal: segment.ordinal,
            text: event.text,
          };
          break;
        }
        case ToolCompletionEventKind.ReasoningDelta: {
          segment = { ...segment, reasoning: segment.reasoning + event.text };
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.ReasoningDelta,
            ordinal: segment.ordinal,
            text: event.text,
          };
          break;
        }
        case ToolCompletionEventKind.RoundStarted: {
          await settleSegment({
            database,
            threadId,
            segment,
            status: AssessmentChatMessageStatus.Completed,
          });
          segment = { ordinal: nextOrdinal, text: "", reasoning: "" };
          nextOrdinal += 1;
          await database.insert(assessmentChatMessage).values({
            threadId,
            ordinal: segment.ordinal,
            role: AssessmentChatMessageRole.Assistant,
            status: AssessmentChatMessageStatus.Streaming,
            payload: { kind: AssessmentChatMessagePayloadKind.Text, text: "" },
          });
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.SegmentStarted,
            ordinal: segment.ordinal,
          };
          break;
        }
        case ToolCompletionEventKind.ToolCall: {
          const ordinal = nextOrdinal;
          nextOrdinal += 1;
          callOrdinals.set(event.callId, ordinal);
          await database.insert(assessmentChatMessage).values({
            threadId,
            ordinal,
            role: AssessmentChatMessageRole.Tool,
            status: AssessmentChatMessageStatus.Completed,
            payload: {
              kind: AssessmentChatMessagePayloadKind.Tool,
              callId: event.callId,
              name: event.name,
              args: event.args,
              result: "",
              truncated: false,
            },
          });
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.ToolCall,
            ordinal,
            callId: event.callId,
            name: event.name,
            args: event.args,
          };
          break;
        }
        case ToolCompletionEventKind.ToolResult: {
          const ordinal = callOrdinals.get(event.callId) ?? nextOrdinal;
          await database
            .update(assessmentChatMessage)
            .set({
              payload: {
                kind: AssessmentChatMessagePayloadKind.Tool,
                callId: event.callId,
                name: event.name,
                args: null,
                result: event.result,
                truncated: event.truncated,
              },
            })
            .where(
              and(
                eq(assessmentChatMessage.threadId, threadId),
                eq(assessmentChatMessage.ordinal, ordinal),
              ),
            );
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.ToolResult,
            ordinal,
            callId: event.callId,
            name: event.name,
            result: event.result,
            truncated: event.truncated,
          };
          break;
        }
        case ToolCompletionEventKind.Done: {
          await database
            .update(assessmentChatMessage)
            .set({
              status: AssessmentChatMessageStatus.Completed,
              payload: {
                kind: AssessmentChatMessagePayloadKind.Text,
                text: segment.text,
                reasoning: segment.reasoning,
              },
              modelId: event.servingModel,
              promptTokens: event.usage.promptTokens,
              completionTokens: event.usage.completionTokens,
            })
            .where(
              and(
                eq(assessmentChatMessage.threadId, threadId),
                eq(assessmentChatMessage.ordinal, segment.ordinal),
              ),
            );
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.Done,
            ordinal: segment.ordinal,
            modelId: event.servingModel,
            promptTokens: event.usage.promptTokens,
            completionTokens: event.usage.completionTokens,
          };
          return;
        }
        case ToolCompletionEventKind.Failed: {
          console.error(
            `[assessment-chat] model call failed on thread ${threadId}:`,
            event.message,
          );
          await settleSegment({
            database,
            threadId,
            segment,
            status: AssessmentChatMessageStatus.Failed,
          });
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.Failed,
            ordinal: segment.ordinal,
            message: event.message,
          };
          return;
        }
      }
    }
  } catch (error: unknown) {
    // A caller-side abort is the recruiter pressing Stop or leaving; persist the
    // in-flight round as failed and report it as canceled, not as a real failure.
    if (!(error instanceof APIUserAbortError)) throw error;
    await settleSegment({
      database,
      threadId,
      segment,
      status: AssessmentChatMessageStatus.Failed,
    });
    yield {
      v: RECRUITER_CHAT_PROTOCOL_VERSION,
      seq: nextSeq(),
      kind: RecruiterChatServerFrameKind.Canceled,
      ordinal: segment.ordinal,
    };
  }
}
