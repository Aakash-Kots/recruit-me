import { and, asc, eq } from "drizzle-orm";
import {
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import { AssessmentChatThreadNotFoundError } from "@/lib/errors/recruiter-chat";
import type {
  AssessmentChatMessageView,
  LoadedAssessmentChatThread,
} from "@/lib/types/recruiter-chat";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { copilotMessage, copilotThread } from "@/server/db/schema";
import { findWorkbenchAssessmentForOrganization } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAssessmentChatThreadServiceInput = {
  userId: string;
  organizationId: string;
  assessmentId: string;
  threadId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string; an unrecognised status reads as
// completed so a corrupt row never leaves a thread stuck showing a live turn.
/** Read a stored chat message status back as the enum, defaulting to completed. */
function toMessageStatus(value: string): CopilotMessageStatus {
  return (
    Object.values(CopilotMessageStatus).find((entry) => entry === value) ??
    CopilotMessageStatus.Completed
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One thread's identity and full, ordinal-ordered history, rendered as views. */
export async function loadAssessmentChatThread({
  userId,
  organizationId,
  assessmentId,
  threadId,
  database = dbRead,
}: LoadAssessmentChatThreadServiceInput): Promise<LoadedAssessmentChatThread> {
  await findWorkbenchAssessmentForOrganization({
    organizationId,
    actorUserId: userId,
    assessmentId,
    database,
  });

  const [thread] = await database
    .select({ title: copilotThread.title })
    .from(copilotThread)
    .where(
      and(
        eq(copilotThread.id, threadId),
        eq(copilotThread.organizationId, organizationId),
        eq(copilotThread.createdByUserId, userId),
      ),
    )
    .limit(1);
  if (thread === undefined) throw new AssessmentChatThreadNotFoundError();

  const rows = await database
    .select({
      ordinal: copilotMessage.ordinal,
      status: copilotMessage.status,
      payload: copilotMessage.payload,
    })
    .from(copilotMessage)
    .where(eq(copilotMessage.threadId, threadId))
    .orderBy(asc(copilotMessage.ordinal));

  const messages = rows.map<AssessmentChatMessageView>((row) => {
    const status = toMessageStatus(row.status);
    switch (row.payload.kind) {
      case CopilotMessagePayloadKind.User:
        return {
          kind: CopilotMessagePayloadKind.Text,
          ordinal: row.ordinal,
          role: CopilotMessageRole.User,
          status,
          text: row.payload.text,
          reasoning: "",
        };
      case CopilotMessagePayloadKind.Text:
        return {
          kind: CopilotMessagePayloadKind.Text,
          ordinal: row.ordinal,
          role: CopilotMessageRole.Assistant,
          status,
          text: row.payload.text,
          reasoning: row.payload.reasoning,
        };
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
        };
    }
  });

  return { threadId, title: thread.title, messages };
}
