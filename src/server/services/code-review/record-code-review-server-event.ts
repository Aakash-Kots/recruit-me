import { EvalRunEventSource } from "@/lib/enums/assessment-evals";
import type { EvalRunEventPayload } from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { recordEvalRunEvents } from "@/server/services/assessment-evals/record-eval-run-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordCodeReviewServerEventInput = {
  runs: readonly ClaimedEvalRun[];
  /** The workflow step's stable name, so a replayed step records nothing twice. */
  step: string;
  payload: EvalRunEventPayload;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Best-effort: live progress is a courtesy, so a failed insert is logged and
// never fails, retries or delays the review step that reported it.
/** Record one batch-workflow event against each of its runs' current attempts. */
export async function recordCodeReviewServerEvent({
  runs,
  step,
  payload,
  database = db,
}: RecordCodeReviewServerEventInput): Promise<void> {
  const occurredAt = new Date();
  await recordEvalRunEvents({
    events: runs.map(({ runId, attempt }) => ({
      runId,
      attempt,
      source: EvalRunEventSource.Server,
      dedupeKey: `${EvalRunEventSource.Server}:${step}`,
      payload,
      occurredAt,
    })),
    database,
  }).catch((error: unknown) => {
    console.error(
      `[code-review] could not record the ${step} progress event:`,
      error,
    );
  });
}
