import { and, eq } from "drizzle-orm";
import {
  AssessmentEvalRunStatus,
  EvalRunEventKind,
  EvalRunEventSource,
} from "@/lib/enums/assessment-evals";
import type { PinEvalRunInputsInput } from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun, assessmentEvalRunEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PinEvalRunInputsServiceInput = PinEvalRunInputsInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PIN_INPUTS_DEDUPE_KEY = "server:pin-inputs";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Written before any model call, so a run that fails later still names what it
// read. False when the run moved on: a newer attempt or a settled row.
/** Stamp a running run with the session record and upstream attempts it reads, and log it. */
export async function pinEvalRunInputs({
  runId,
  attempt,
  sessionRecordId,
  upstreamAttempts,
  database = db,
}: PinEvalRunInputsServiceInput): Promise<boolean> {
  return database.transaction(async (transaction) => {
    const [pinned] = await transaction
      .update(assessmentEvalRun)
      .set({ sessionRecordId, upstreamAttempts })
      .where(
        and(
          eq(assessmentEvalRun.id, runId),
          eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
          eq(assessmentEvalRun.attempt, attempt),
        ),
      )
      .returning({ id: assessmentEvalRun.id });
    if (pinned === undefined) return false;

    await transaction
      .insert(assessmentEvalRunEvent)
      .values({
        runId,
        attempt,
        source: EvalRunEventSource.Server,
        kind: EvalRunEventKind.InputsPinned,
        dedupeKey: PIN_INPUTS_DEDUPE_KEY,
        payload: {
          kind: EvalRunEventKind.InputsPinned,
          sessionRecordId,
          upstreamAttempts,
        },
        occurredAt: new Date(),
      })
      .onConflictDoNothing({
        target: [
          assessmentEvalRunEvent.runId,
          assessmentEvalRunEvent.attempt,
          assessmentEvalRunEvent.dedupeKey,
        ],
      });
    return true;
  });
}
