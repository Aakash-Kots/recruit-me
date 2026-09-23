import { and, asc, eq } from "drizzle-orm";
import {
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
} from "@/lib/enums/recruiter-chat";
import { AssessmentChatThreadNotFoundError } from "@/lib/errors/recruiter-chat";
import type {
  AssessmentChatMessageView,
  LoadedAssessmentChatThread,
} from "@/lib/types/recruiter-chat";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentChatMessage, assessmentChatThread } from "@/server/db/schema";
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
function toMessageStatus(value: string): AssessmentChatMessageStatus {
  return (
    Object.values(AssessmentChatMessageStatus).find(
      (entry) => entry === value,
    ) ?? AssessmentChatMessageStatus.Completed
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
    .select({ title: assessmentChatThread.title })
    .from(assessmentChatThread)
    .where(
      and(
        eq(assessmentChatThread.id, threadId),
        eq(assessmentChatThread.organizationId, organizationId),
        eq(assessmentChatThread.assessmentId, assessmentId),
      ),
    )
    .limit(1);
  if (thread === undefined) throw new AssessmentChatThreadNotFoundError();

  const rows = await database
    .select({
      ordinal: assessmentChatMessage.ordinal,
      role: assessmentChatMessage.role,
      status: assessmentChatMessage.status,
      payload: assessmentChatMessage.payload,
    })
    .from(assessmentChatMessage)
    .where(eq(assessmentChatMessage.threadId, threadId))
    .orderBy(asc(assessmentChatMessage.ordinal));

  const messages = rows.map<AssessmentChatMessageView>((row) => {
    if (row.payload.kind === AssessmentChatMessagePayloadKind.Tool) {
      return {
        kind: AssessmentChatMessagePayloadKind.Tool,
        ordinal: row.ordinal,
        callId: row.payload.callId,
        name: row.payload.name,
        args: row.payload.args,
        result: row.payload.result,
        truncated: row.payload.truncated,
      };
    }
    return {
      kind: AssessmentChatMessagePayloadKind.Text,
      ordinal: row.ordinal,
      role:
        row.role === AssessmentChatMessageRole.User
          ? AssessmentChatMessageRole.User
          : AssessmentChatMessageRole.Assistant,
      status: toMessageStatus(row.status),
      text: row.payload.text,
      reasoning: row.payload.reasoning ?? "",
    };
  });

  return { threadId, title: thread.title, messages };
}
