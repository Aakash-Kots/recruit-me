import { and, asc, eq, gt, max } from "drizzle-orm";
import { APIUserAbortError } from "openai";
import { MODEL_COPILOT, MODEL_COPILOT_FALLBACKS } from "@/lib/constants/models";
import {
  COPILOT_MAX_TOOL_TURNS,
  COPILOT_PROTOCOL_VERSION,
  COPILOT_TIMEOUT_MS,
  COPILOT_TOOL_EFFECT,
  COPILOT_TOOL_RESULT_MAX_CHARS,
} from "@/lib/constants/copilot";
import { LlmCallStage, ToolCompletionEventKind } from "@/lib/enums/ai";
import {
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
  CopilotServerFrameKind,
  CopilotThreadAccess,
  CopilotToolEffect,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { CopilotReadOnlyError } from "@/lib/errors/copilot";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { buildCopilotMessages } from "@/lib/helpers/copilot/build-copilot-messages";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import type { CopilotEntityRef, CopilotServerFrame } from "@/lib/schemas";
import type { CopilotHistoryMessage } from "@/lib/types/copilot";
import { runToolCompletion } from "@/server/ai/tool-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  copilotAction,
  copilotMessage,
  copilotThread,
  organization,
} from "@/server/db/schema";
import { buildCopilotTools } from "@/server/services/copilot/build-copilot-tools";
import {
  readCopilotThreadActions,
  resolveCopilotThreadAccess,
  toCopilotActionView,
} from "@/server/services/copilot/helpers";
import { resolveCopilotFocus } from "@/server/services/copilot/resolve-copilot-focus";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `nextSeq` is the hub's per-thread replay clock: run-turn stamps every frame it
// yields with it, so the hub only has to ring-buffer and fan out.
type RunCopilotTurnInput = {
  organizationId: string;
  actorUserId: string;
  threadId: string;
  userText: string;
  /** The refs the recruiter pinned; resolved and relabeled here before they are stored. */
  focus: readonly CopilotEntityRef[];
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
  /** The recruiter stopped the turn, so a reload says so rather than calling it a failure. */
  isCanceled: boolean;
};

type AbandonTurnInput = {
  database: DbOrTransaction;
  threadId: string;
  segment: ChatSegment;
  userOrdinal: number;
  isCanceled: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string; coerce it to the enum so the
// message builder's role and status comparisons hold, defaulting conservatively.
/** Read a stored message role back as the enum, defaulting to assistant. */
function toMessageRole(value: string): CopilotMessageRole {
  return (
    Object.values(CopilotMessageRole).find((entry) => entry === value) ??
    CopilotMessageRole.Assistant
  );
}

/** Read a stored message status back as the enum, defaulting to completed. */
function toMessageStatus(value: string): CopilotMessageStatus {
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
  isCanceled,
}: SettleSegmentInput): Promise<void> {
  await database
    .update(copilotMessage)
    .set({
      status,
      payload: {
        kind: CopilotMessagePayloadKind.Text,
        text: segment.text,
        reasoning: segment.reasoning,
        ...(isCanceled && { canceled: true }),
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
  isCanceled,
}: AbandonTurnInput): Promise<void> {
  await database.transaction(async (tx) => {
    await settleSegment({
      database: tx,
      threadId,
      segment,
      status: CopilotMessageStatus.Failed,
      isCanceled,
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
 * for one copilot turn, writing every row so a reload never re-runs a tool.
 */
export async function* runCopilotTurn({
  organizationId,
  actorUserId,
  threadId,
  userText,
  focus,
  nextSeq,
  signal,
  database = db,
}: RunCopilotTurnInput): AsyncGenerator<CopilotServerFrame> {
  const startedAt = Date.now();
  // One clock for the whole turn, so every proposal's expiry and the replay's
  // expired check agree.
  const now = new Date(startedAt);
  // Re-checked per turn rather than trusted from the socket's token, so a member
  // removed or demoted mid-session stops being able to write straight away.
  const access = await resolveCopilotThreadAccess({
    organizationId,
    userId: actorUserId,
    threadId,
    database,
  });
  if (access !== CopilotThreadAccess.Author) throw new CopilotReadOnlyError();

  const [workspace] = await database
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);
  if (workspace === undefined) throw new OrganizationMembershipRequiredError();

  const resolvedFocus = await resolveCopilotFocus({
    organizationId,
    refs: focus,
    database,
  });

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
        payload: {
          kind: CopilotMessagePayloadKind.User,
          text: userText,
          focus: resolvedFocus,
        },
        createdAt: now,
        completedAt: new Date(),
      },
      {
        threadId,
        ordinal: assistantOrdinal,
        role: CopilotMessageRole.Assistant,
        status: CopilotMessageStatus.Streaming,
        payload: {
          kind: CopilotMessagePayloadKind.Text,
          text: "",
          reasoning: "",
        },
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

  yield {
    v: COPILOT_PROTOCOL_VERSION,
    seq: nextSeq(),
    kind: CopilotServerFrameKind.UserAccepted,
    ordinal: userOrdinal,
    text: userText,
    focus: resolvedFocus,
    sentAt: now.toISOString(),
  };

  const actionsByMessageId = await readCopilotThreadActions({
    threadId,
    database,
  });
  const historyRows = await database
    .select({
      id: copilotMessage.id,
      ordinal: copilotMessage.ordinal,
      role: copilotMessage.role,
      status: copilotMessage.status,
      payload: copilotMessage.payload,
    })
    .from(copilotMessage)
    .where(eq(copilotMessage.threadId, threadId))
    .orderBy(asc(copilotMessage.ordinal));
  const history = historyRows.map<CopilotHistoryMessage>((row) => ({
    ordinal: row.ordinal,
    role: toMessageRole(row.role),
    status: toMessageStatus(row.status),
    payload: row.payload,
    action: actionsByMessageId.get(row.id) ?? null,
  }));

  const tools = buildCopilotTools({
    organizationId,
    actorUserId,
    threadId,
    now,
    database,
  });

  const toolCalls = new Map<string, PendingToolCall>();
  let nextOrdinal = assistantOrdinal + 1;
  let segment: ChatSegment = {
    ordinal: assistantOrdinal,
    text: "",
    reasoning: "",
  };

  try {
    for await (const event of runToolCompletion({
      models: [MODEL_COPILOT, ...MODEL_COPILOT_FALLBACKS],
      messages: buildCopilotMessages({
        organizationName: workspace.name,
        history,
        now,
      }),
      tools,
      stage: LlmCallStage.Copilot,
      maxToolTurns: COPILOT_MAX_TOOL_TURNS,
      toolResultMaxChars: COPILOT_TOOL_RESULT_MAX_CHARS,
      timeoutMs: COPILOT_TIMEOUT_MS,
      signal,
    })) {
      switch (event.kind) {
        case ToolCompletionEventKind.Delta: {
          segment = { ...segment, text: segment.text + event.text };
          yield {
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.Delta,
            ordinal: segment.ordinal,
            text: event.text,
          };
          break;
        }
        case ToolCompletionEventKind.ReasoningDelta: {
          segment = { ...segment, reasoning: segment.reasoning + event.text };
          yield {
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.ReasoningDelta,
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
            isCanceled: false,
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
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.SegmentStarted,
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
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.ToolCall,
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
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.ToolResult,
            ordinal: pending.ordinal,
            callId: event.callId,
            name: event.name,
            result: event.result,
            truncated: event.truncated,
            isError: event.isError,
          };
          if (
            COPILOT_TOOL_EFFECT[event.name] !== CopilotToolEffect.Propose ||
            event.isError
          ) {
            break;
          }
          // A successful proposal wrote its pending row before returning, so the
          // card follows its step straight away.
          const [proposed] = await database
            .select()
            .from(copilotAction)
            .where(
              and(
                eq(copilotAction.threadId, threadId),
                eq(copilotAction.callId, event.callId),
              ),
            )
            .limit(1);
          if (proposed !== undefined) {
            yield {
              v: COPILOT_PROTOCOL_VERSION,
              seq: nextSeq(),
              kind: CopilotServerFrameKind.ActionProposed,
              ordinal: pending.ordinal,
              callId: event.callId,
              action: toCopilotActionView(proposed),
            };
          }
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
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.Done,
            ordinal: segment.ordinal,
            modelId: event.servingModel,
            promptTokens: event.usage.promptTokens,
            completionTokens: event.usage.completionTokens,
            durationMs: Date.now() - startedAt,
          };
          return;
        }
        case ToolCompletionEventKind.Failed: {
          console.error(
            `[copilot] model call failed on thread ${threadId}:`,
            event.message,
          );
          await abandonTurn({
            database,
            threadId,
            segment,
            userOrdinal,
            isCanceled: false,
          });
          yield {
            v: COPILOT_PROTOCOL_VERSION,
            seq: nextSeq(),
            kind: CopilotServerFrameKind.Failed,
            ordinal: segment.ordinal,
            message: event.message,
            reason: CopilotTurnFailure.Errored,
          };
          return;
        }
      }
    }
  } catch (error: unknown) {
    // A caller-side abort is the recruiter pressing Stop or leaving; persist the
    // in-flight round as failed and report it as canceled, not as a real failure.
    if (!(error instanceof APIUserAbortError)) throw error;
    await abandonTurn({
      database,
      threadId,
      segment,
      userOrdinal,
      isCanceled: true,
    });
    yield {
      v: COPILOT_PROTOCOL_VERSION,
      seq: nextSeq(),
      kind: CopilotServerFrameKind.Canceled,
      ordinal: segment.ordinal,
    };
  }
}
