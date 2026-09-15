import { and, asc, eq, max } from "drizzle-orm";
import { APIUserAbortError } from "openai";
import { MODEL_RECRUITER_ASSESSMENT_CHAT } from "@/lib/constants/models";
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

type MarkAssistantFailedInput = {
  database: DbOrTransaction;
  threadId: string;
  ordinal: number;
  text: string;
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

/** Mark the assistant answer row failed, keeping whatever text had streamed in. */
async function markAssistantFailed({
  database,
  threadId,
  ordinal,
  text,
}: MarkAssistantFailedInput): Promise<void> {
  await database
    .update(assessmentChatMessage)
    .set({
      status: AssessmentChatMessageStatus.Failed,
      payload: { kind: AssessmentChatMessagePayloadKind.Text, text },
    })
    .where(
      and(
        eq(assessmentChatMessage.threadId, threadId),
        eq(assessmentChatMessage.ordinal, ordinal),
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

  // User row at max + 1, the assistant answer row at max + 2 (streaming), so a
  // reload during the turn shows the in-flight answer; tool rows follow at + 3.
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
  let nextToolOrdinal = assistantOrdinal + 1;
  let answerText = "";

  try {
    for await (const event of runToolCompletion({
      model: MODEL_RECRUITER_ASSESSMENT_CHAT,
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
          answerText += event.text;
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.Delta,
            ordinal: assistantOrdinal,
            text: event.text,
          };
          break;
        }
        case ToolCompletionEventKind.ToolCall: {
          const ordinal = nextToolOrdinal;
          nextToolOrdinal += 1;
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
          const ordinal = callOrdinals.get(event.callId) ?? nextToolOrdinal;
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
                text: answerText,
              },
              modelId: event.servingModel,
              promptTokens: event.usage.promptTokens,
              completionTokens: event.usage.completionTokens,
            })
            .where(
              and(
                eq(assessmentChatMessage.threadId, threadId),
                eq(assessmentChatMessage.ordinal, assistantOrdinal),
              ),
            );
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.Done,
            ordinal: assistantOrdinal,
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
          await markAssistantFailed({
            database,
            threadId,
            ordinal: assistantOrdinal,
            text: answerText,
          });
          yield {
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: RecruiterChatServerFrameKind.Failed,
            ordinal: assistantOrdinal,
            message: event.message,
          };
          return;
        }
      }
    }
  } catch (error: unknown) {
    // A caller-side abort is the recruiter pressing Stop or leaving; persist the
    // partial answer as failed and report it as canceled, not as a real failure.
    if (!(error instanceof APIUserAbortError)) throw error;
    await markAssistantFailed({
      database,
      threadId,
      ordinal: assistantOrdinal,
      text: answerText,
    });
    yield {
      v: RECRUITER_CHAT_PROTOCOL_VERSION,
      seq: nextSeq(),
      kind: RecruiterChatServerFrameKind.Canceled,
      ordinal: assistantOrdinal,
    };
  }
}
