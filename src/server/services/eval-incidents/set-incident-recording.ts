import { and, eq, exists, sql } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { IncidentRecordingWrite } from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentEvalIncident,
  assessmentEvalRun,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetIncidentRecordingInput = {
  runId: string;
  attempt: number;
  recordings: readonly IncidentRecordingWrite[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Guarded on the run still running this attempt, so a step replayed after a
// re-run or a settle never writes onto rows another attempt is reading.
/** Write the recording check's result onto each named incident of a running attempt. */
export async function setIncidentRecording({
  runId,
  attempt,
  recordings,
  database = db,
}: SetIncidentRecordingInput): Promise<void> {
  if (recordings.length === 0) return;
  await database.transaction(async (transaction) => {
    const isRunning = exists(
      transaction
        .select({ one: sql`1` })
        .from(assessmentEvalRun)
        .where(
          and(
            eq(assessmentEvalRun.id, runId),
            eq(assessmentEvalRun.attempt, attempt),
            eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
          ),
        ),
    );
    for (const { key, recording } of recordings) {
      await transaction
        .update(assessmentEvalIncident)
        .set({ recording })
        .where(
          and(
            eq(assessmentEvalIncident.runId, runId),
            eq(assessmentEvalIncident.attempt, attempt),
            eq(assessmentEvalIncident.key, key),
            isRunning,
          ),
        );
    }
  });
}
