import { and, asc, eq } from "drizzle-orm";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import type {
  CopilotMessageView,
  LoadedCopilotThread,
} from "@/lib/types/copilot";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { copilotMessage, copilotThread, user } from "@/server/db/schema";
import {
  readCopilotThreadActions,
  resolveCopilotThreadAccess,
} from "@/server/services/copilot/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCopilotThreadServiceInput = {
  userId: string;
  organizationId: string;
  threadId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string; an unrecognised status reads as
// completed so a corrupt row never leaves a thread stuck showing a live turn.
/** Read a stored copilot message status back as the enum, defaulting to completed. */
function toMessageStatus(value: string): CopilotMessageStatus {
  return (
    Object.values(CopilotMessageStatus).find((entry) => entry === value) ??
    CopilotMessageStatus.Completed
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One thread's identity, the viewer's access, and its ordinal-ordered history as views. */
export async function loadCopilotThread({
  userId,
  organizationId,
  threadId,
  database = dbRead,
}: LoadCopilotThreadServiceInput): Promise<LoadedCopilotThread> {
  const access = await resolveCopilotThreadAccess({
    organizationId,
    userId,
    threadId,
    database,
  });

  const [thread] = await database
    .select({
      title: copilotThread.title,
      createdAt: copilotThread.createdAt,
      authorName: user.name,
    })
    .from(copilotThread)
    .leftJoin(user, eq(user.id, copilotThread.createdByUserId))
    .where(
      and(
        eq(copilotThread.id, threadId),
        eq(copilotThread.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (thread === undefined) throw new CopilotThreadNotFoundError();

  const actionsByMessageId = await readCopilotThreadActions({
    threadId,
    database,
  });
  const rows = await database
    .select({
      id: copilotMessage.id,
      ordinal: copilotMessage.ordinal,
      status: copilotMessage.status,
      payload: copilotMessage.payload,
      createdAt: copilotMessage.createdAt,
      completedAt: copilotMessage.completedAt,
    })
    .from(copilotMessage)
    .where(eq(copilotMessage.threadId, threadId))
    .orderBy(asc(copilotMessage.ordinal));

  const messages = rows.map<CopilotMessageView>((row, index) => {
    const status = toMessageStatus(row.status);
    switch (row.payload.kind) {
      case CopilotMessagePayloadKind.User:
        return {
          kind: CopilotMessagePayloadKind.User,
          ordinal: row.ordinal,
          status,
          text: row.payload.text,
          focus: row.payload.focus ?? [],
          sentAt: row.createdAt.toISOString(),
        };
      case CopilotMessagePayloadKind.Text: {
        // A turn's clock starts at its prompt, the nearest user row before this one.
        const promptedAt = rows
          .slice(0, index)
          .findLast(
            (earlier) =>
              earlier.payload.kind === CopilotMessagePayloadKind.User,
          )?.createdAt;
        return {
          kind: CopilotMessagePayloadKind.Text,
          ordinal: row.ordinal,
          status,
          text: row.payload.text,
          durationMs:
            status === CopilotMessageStatus.Completed &&
            row.completedAt !== null &&
            promptedAt !== undefined
              ? row.completedAt.getTime() - promptedAt.getTime()
              : null,
          // Only a stop is stored; every other failed round reloads as an error.
          failure:
            status !== CopilotMessageStatus.Failed
              ? null
              : row.payload.canceled === true
                ? CopilotTurnFailure.Canceled
                : CopilotTurnFailure.Errored,
        };
      }
      case CopilotMessagePayloadKind.Tool:
        return {
          kind: CopilotMessagePayloadKind.Tool,
          ordinal: row.ordinal,
          status,
          callId: row.payload.callId,
          name: row.payload.name,
          args: row.payload.args,
          result: row.payload.result,
          truncated: row.payload.truncated,
          isError: row.payload.isError,
          action: actionsByMessageId.get(row.id) ?? null,
        };
    }
  });

  return {
    threadId,
    title: thread.title,
    createdAt: thread.createdAt,
    access,
    authorName: thread.authorName,
    messages,
  };
}
