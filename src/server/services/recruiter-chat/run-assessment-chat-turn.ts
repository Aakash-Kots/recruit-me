import { and, asc, eq, gt, max } from "drizzle-orm";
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
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import { RecruiterChatServerFrameKind } from "@/lib/enums/recruiter-chat";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { buildAssessmentChatMessages } from "@/lib/helpers/recruiter-chat/build-assessment-chat-messages";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import type { AssessmentChatServerFrame } from "@/lib/schemas";
import type { AssessmentChatHistoryMessage } from "@/lib/types/recruiter-chat";
import { runToolCompletion } from "@/server/ai/tool-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotMessage, copilotThread } from "@/server/db/schema";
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

// Held from call to result so the result write keeps the args the call streamed.
type PendingToolCall = {
  ordinal: number;
  args: unknown;
};

type SettleSegmentInput = {
  database: DbOrTransaction;
  threadId: string;
  segment: ChatSegment;
  status: CopilotMessageStatus;
};

type AbandonTurnInput = {
  database: DbOrTransaction;
  threadId: string;
  segment: ChatSegment;
  userOrdinal: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string; coerce it to the enum so the
// message builder's role and status comparisons hold, defaulting conservatively.
/** Read a stored chat role back as the enum, defaulting to assistant. */
function toChatRole(value: string): CopilotMessageRole {
  return (
    Object.values(CopilotMessageRole).find((entry) => entry === value) ??
    CopilotMessageRole.Assistant
  );
}

/** Read a stored chat status back as the enum, defaulting to completed. */
function toChatStatus(value: string): CopilotMessageStatus {
  return (
    Object.values(CopilotMessageStatus).find((entry) => entry === value) ??
    CopilotMessageStatus.Completed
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
    .update(copilotMessage)
    .set({
      status,
      payload: {
        kind: CopilotMessagePayloadKind.Text,
        text: segment.text,
        reasoning: segment.reasoning,
      },
      completedAt: new Date(),
    })
    .where(
      and(
        eq(copilotMessage.threadId, threadId),
        eq(copilotMessage.ordinal, segment.ordinal),
      ),
    );
}

// A tool cut off mid-call would otherwise read as running forever after a reload.
/** Fail the in-flight round and every tool row the turn left streaming. */
async function abandonTurn({
  database,
  threadId,
  segment,
  userOrdinal,
}: AbandonTurnInput): Promise<void> {
  await database.transaction(async (tx) => {
    await settleSegment({
      database: tx,
      threadId,
      segment,
      status: CopilotMessageStatus.Failed,
    });
    await tx
      .update(copilotMessage)
      .set({ status: CopilotMessageStatus.Failed, completedAt: new Date() })
      .where(
        and(
          eq(copilotMessage.threadId, threadId),
          eq(copilotMessage.status, CopilotMessageStatus.Streaming),
          gt(copilotMessage.ordinal, userOrdinal),
        ),
      );
  });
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
    .select({ value: max(copilotMessage.ordinal) })
    .from(copilotMessage)
    .where(eq(copilotMessage.threadId, threadId));
  const userOrdinal = (currentMax ?? -1) + 1;
  const assistantOrdinal = userOrdinal + 1;

  await database.transaction(async (tx) => {
    await tx.insert(copilotMessage).values([
      {
        threadId,
        ordinal: userOrdinal,
        role: CopilotMessageRole.User,
        status: CopilotMessageStatus.Completed,
        payload: { kind: CopilotMessagePayloadKind.User, text: userText },
        completedAt: new Date(),
      },
      {
        threadId,
        ordinal: assistantOrdinal,
        role: CopilotMessageRole.Assistant,
        status: CopilotMessageStatus.Streaming,
        payload: { kind: CopilotMessagePayloadKind.Text, text: "", reasoning: "" },
      },
    ]);
    // The first message names the freshly-created, placeholder-titled thread.
    const titlePatch =
      userOrdinal === 0 ? { title: deriveSessionTitle(userText) } : {};
    await tx
      .update(copilotThread)
      .set({ lastMessageAt: new Date(), ...titlePatch })
      .where(eq(copilotThread.id, threadId));
  });

  const historyRows = await database
    .select({
      ordinal: copilotMessage.ordinal,
      role: copilotMessage.role,
      status: copilotMessage.status,
      payload: copilotMessage.payload,
    })
    .from(copilotMessage)
    .where(eq(copilotMessage.threadId, threadId))
    .orderBy(asc(copilotMessage.ordinal));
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

  const toolCalls = new Map<string, PendingToolCall>();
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
            status: CopilotMessageStatus.Completed,
          });
          segment = { ordinal: nextOrdinal, text: "", reasoning: "" };
          nextOrdinal += 1;
          await database.insert(copilotMessage).values({
            threadId,
            ordinal: segment.ordinal,
            role: CopilotMessageRole.Assistant,
            status: CopilotMessageStatus.Streaming,
            payload: {
              kind: CopilotMessagePayloadKind.Text,
              text: "",
              reasoning: "",
            },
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
          toolCalls.set(event.callId, { ordinal, args: event.args });
          await database.insert(copilotMessage).values({
            threadId,
            ordinal,
            role: CopilotMessageRole.Tool,
            status: CopilotMessageStatus.Streaming,
            payload: {
              kind: CopilotMessagePayloadKind.Tool,
              callId: event.callId,
              name: event.name,
              args: event.args,
              result: null,
              truncated: false,
              isError: false,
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
          // The loop always yields a call before its result, so this never misses.
          const pending = toolCalls.get(event.callId);
          if (pending === undefined) {
            throw new Error(`Tool result without a call: ${event.callId}`);
          }
          await database
            .update(copilotMessage)
            .set({
              status: CopilotMessageStatus.Completed,
              payload: {
                kind: CopilotMessagePayloadKind.Tool,
                callId: event.callId,
                name: event.name,
                args: pending.args,
                result: event.result,
                truncated: event.truncated,
                isError: event.isError,
              },
              completedAt: new Date(),
            })
            .where(
              and(
                eq(copilotMessage.threadId, threadId),
                eq(copilotMessage.ordinal, pending.ordinal),
              ),
            );
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.ToolResult,
            ordinal: pending.ordinal,
            callId: event.callId,
            name: event.name,
            result: event.result,
            truncated: event.truncated,
            isError: event.isError,
          };
          break;
        }
        case ToolCompletionEventKind.Done: {
          await database
            .update(copilotMessage)
            .set({
              status: CopilotMessageStatus.Completed,
              payload: {
                kind: CopilotMessagePayloadKind.Text,
                text: segment.text,
                reasoning: segment.reasoning,
              },
              modelId: event.servingModel,
              promptTokens: event.usage.promptTokens,
              completionTokens: event.usage.completionTokens,
              completedAt: new Date(),
            })
            .where(
              and(
                eq(copilotMessage.threadId, threadId),
                eq(copilotMessage.ordinal, segment.ordinal),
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
          await abandonTurn({ database, threadId, segment, userOrdinal });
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
    await abandonTurn({ database, threadId, segment, userOrdinal });
    yield {
      v: RECRUITER_CHAT_PROTOCOL_VERSION,
      seq: nextSeq(),
      kind: RecruiterChatServerFrameKind.Canceled,
      ordinal: segment.ordinal,
    };
  }
}
