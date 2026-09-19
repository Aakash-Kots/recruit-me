import {
  AgentMessageRole,
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
} from "@/lib/enums/workbench";
import { type AgentTranscriptEntry } from "@/lib/schemas";
import { type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentMessage } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordRedactedOnDeviceNotesInput = {
  /** Db ids of the sessions whose batch declared redaction happened on-device. */
  agentSessionIds: readonly string[];
  occurredAt: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The capture CLI owns transcript ordinals from zero up, so a fixed negative
// ordinal can never collide with a real row and sorts the note to the front.
const REDACTED_ON_DEVICE_NOTE_ORDINAL = -1;

const REDACTED_ON_DEVICE_PAYLOAD: AgentTranscriptEntry = {
  kind: AgentTranscriptEntryKind.SystemNote,
  note: AgentSystemNoteKind.RedactedOnDevice,
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One note per session, made idempotent by the (session, ordinal) unique index:
// a replayed batch conflicts on the reserved ordinal and inserts nothing.
/** Record a once-per-session note that a session's text was redacted before it was pushed. */
export async function recordRedactedOnDeviceNotes({
  agentSessionIds,
  occurredAt,
  database,
}: RecordRedactedOnDeviceNotesInput): Promise<void> {
  if (agentSessionIds.length === 0) return;
  await database
    .insert(assessmentAgentMessage)
    .values(
      agentSessionIds.map((agentSessionId) => ({
        agentSessionId,
        ordinal: REDACTED_ON_DEVICE_NOTE_ORDINAL,
        role: AgentMessageRole.System,
        payload: REDACTED_ON_DEVICE_PAYLOAD,
        occurredAt,
      })),
    )
    .onConflictDoNothing({
      target: [assessmentAgentMessage.agentSessionId, assessmentAgentMessage.ordinal],
    });
}
