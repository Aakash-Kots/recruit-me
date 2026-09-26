import { and, eq, sql } from "drizzle-orm";
import { COPILOT_ACTION_TTL_MS } from "@/lib/constants/copilot";
import {
  CopilotActionStatus,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import type { CopilotActionInput, CopilotActionPreview } from "@/lib/schemas";
import type { CopilotProposalResult } from "@/lib/types/copilot";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotAction, copilotMessage } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProposeCopilotActionInput = {
  organizationId: string;
  actorUserId: string;
  threadId: string;
  callId: string;
  /** The turn's clock, so every proposal in a turn expires together. */
  now: Date;
  input: CopilotActionInput;
  preview: CopilotActionPreview;
  /** The preview as one sentence, which is all the model reads back. */
  summary: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROPOSAL_NOTE =
  "Nothing has changed yet. The recruiter confirms or dismisses this on its card; do not say it is done.";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The tool row is written before the tool runs, and only the live turn has streaming
// rows, so a provider reusing call ids across turns cannot attach to the wrong one.
/** Store a checked change as a pending action on its tool row and tell the model it waits. */
export async function proposeCopilotAction({
  organizationId,
  actorUserId,
  threadId,
  callId,
  now,
  input,
  preview,
  summary,
  database = db,
}: ProposeCopilotActionInput): Promise<CopilotProposalResult> {
  const [toolRow] = await database
    .select({ id: copilotMessage.id })
    .from(copilotMessage)
    .where(
      and(
        eq(copilotMessage.threadId, threadId),
        eq(copilotMessage.status, CopilotMessageStatus.Streaming),
        eq(sql`${copilotMessage.payload}->>'callId'`, callId),
      ),
    )
    .limit(1);
  if (toolRow === undefined) {
    throw new Error(`Proposal without a streaming tool row: ${callId}`);
  }

  const [created] = await database
    .insert(copilotAction)
    .values({
      organizationId,
      threadId,
      messageId: toolRow.id,
      callId,
      kind: input.kind,
      status: CopilotActionStatus.Pending,
      input,
      preview,
      proposedByUserId: actorUserId,
      proposedAt: now,
      expiresAt: new Date(now.getTime() + COPILOT_ACTION_TTL_MS),
    })
    .returning({ id: copilotAction.id });
  if (created === undefined) {
    throw new Error(`Proposal row was not written: ${callId}`);
  }

  return {
    actionId: created.id,
    status: CopilotActionStatus.Pending,
    summary,
    note: PROPOSAL_NOTE,
  };
}
