import { and, eq, isNull, lt } from "drizzle-orm";
import { RECORDING_OBSERVATION_PROMPT_VERSION } from "@/lib/constants/recording-observations";
import { RecordingObservationScope } from "@/lib/enums/recording-observations";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  StoredTimeline,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRecordingObservation } from "@/server/db/schema";
import { addEvalRunCost } from "@/server/services/assessment-evals/add-eval-run-cost";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreRecordingObservationBase = {
  runId: string;
  attempt: number;
  assessmentId: string;
  /** Null on a timeline grouped in code. */
  modelId: string | null;
  providerSlug: string | null;
  /** Every call billed for this row, re-asks included; null when none reported one. */
  usage: OpenRouterUsage | null;
  database?: DbOrTransaction;
};

type StoreWindowObservationInput = StoreRecordingObservationBase & {
  scope: RecordingObservationScope.Window;
  observation: StoredWindowObservation;
};

type StoreTimelineInput = StoreRecordingObservationBase & {
  scope: RecordingObservationScope.Timeline;
  observation: StoredTimeline;
  /** The span of the windows the timeline was rolled up from. */
  startedAt: Date;
  endedAt: Date;
};

type StoreRecordingObservationInput = StoreWindowObservationInput | StoreTimelineInput;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Replaces rather than upserts, so a retried step writes the same single row and
// bills once; an earlier attempt's rows for the run are cleared as the new one writes.
/** Store one window observation or the timeline for a run attempt, and add its cost to the run. */
export async function storeRecordingObservation(
  input: StoreRecordingObservationInput,
): Promise<void> {
  const { runId, attempt, assessmentId, modelId, providerSlug, usage, database = db } = input;
  const windowKey =
    input.scope === RecordingObservationScope.Window ? input.observation.windowKey : null;

  await database.transaction(async (transaction) => {
    await transaction
      .delete(assessmentRecordingObservation)
      .where(
        and(
          eq(assessmentRecordingObservation.runId, runId),
          lt(assessmentRecordingObservation.attempt, attempt),
        ),
      );
    const replaced = await transaction
      .delete(assessmentRecordingObservation)
      .where(
        and(
          eq(assessmentRecordingObservation.runId, runId),
          eq(assessmentRecordingObservation.attempt, attempt),
          eq(assessmentRecordingObservation.scope, input.scope),
          windowKey === null
            ? isNull(assessmentRecordingObservation.windowKey)
            : eq(assessmentRecordingObservation.windowKey, windowKey),
        ),
      )
      .returning({ id: assessmentRecordingObservation.id });
    await transaction.insert(assessmentRecordingObservation).values({
      runId,
      attempt,
      assessmentId,
      scope: input.scope,
      windowKey,
      windowOrdinal:
        input.scope === RecordingObservationScope.Window
          ? input.observation.windowOrdinal
          : null,
      startedAt:
        input.scope === RecordingObservationScope.Window
          ? new Date(input.observation.startedAt)
          : input.startedAt,
      endedAt:
        input.scope === RecordingObservationScope.Window
          ? new Date(input.observation.endedAt)
          : input.endedAt,
      promptVersion:
        input.scope === RecordingObservationScope.Window
          ? input.observation.promptVersion
          : RECORDING_OBSERVATION_PROMPT_VERSION,
      modelId,
      providerSlug,
      observation: input.observation,
      inputTokens: usage?.promptTokens ?? null,
      outputTokens: usage?.completionTokens ?? null,
    });
    // A replayed step already billed the row it replaces.
    if (replaced.length === 0) {
      await addEvalRunCost({
        runId,
        attempt,
        costNanoUsd: usage?.costNanoUsd ?? null,
        database: transaction,
      });
    }
  });
}
