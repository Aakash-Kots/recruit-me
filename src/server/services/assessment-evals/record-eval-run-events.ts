import type { EvalRunEventRecord } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRunEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordEvalRunEventsInput = {
  events: readonly EvalRunEventRecord[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A replayed Inngest step or a resent reviewer batch hits the dedupe index and
// stores nothing, so every caller may retry freely.
/** Store a run attempt's progress events, skipping any already stored. */
export async function recordEvalRunEvents({
  events,
  database = db,
}: RecordEvalRunEventsInput): Promise<void> {
  if (events.length === 0) return;
  await database
    .insert(assessmentEvalRunEvent)
    .values(
      events.map((event) => ({
        runId: event.runId,
        attempt: event.attempt,
        source: event.source,
        kind: event.payload.kind,
        dedupeKey: event.dedupeKey,
        payload: event.payload,
        occurredAt: event.occurredAt,
      })),
    )
    .onConflictDoNothing({
      target: [
        assessmentEvalRunEvent.runId,
        assessmentEvalRunEvent.attempt,
        assessmentEvalRunEvent.dedupeKey,
      ],
    });
}
