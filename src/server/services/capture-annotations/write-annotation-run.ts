import { and, eq } from "drizzle-orm";
import {
  CaptureAnnotationKind,
  CaptureAnnotationProducer,
  CaptureAnnotationRunStatus,
  PromptIntent,
} from "@/lib/enums/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import { toObservationRows } from "@/lib/helpers/capture-annotations/to-observation-rows";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import type { CaptureAnnotationValue } from "@/lib/types/capture";
import type { CaptureAnnotationRunAnswers } from "@/lib/types/capture-annotations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotation, captureAnnotationRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteAnnotationRunInput = CaptureAnnotationRunAnswers & {
  runId: string;
  /** The model that served the run; null when it had nothing to label. */
  modelId: string | null;
  database?: DbOrTransaction;
};

type AnnotationRowFields = {
  subjectKey: string | null;
  itemKey: string | null;
  rangeStart: Date | null;
  rangeEnd: Date | null;
  value: CaptureAnnotationValue;
  quote: string | null;
};

type RunContents = {
  itemCount: number;
  unclearCount: number;
  rows: AnnotationRowFields[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An observation run counts its items, not its window rows, and a window it
// could not read or never got an answer for is its unclear.
/** A run's rows and the counts its run row carries, by kind. */
function toRunContents(answers: CaptureAnnotationRunAnswers): RunContents {
  if (answers.kind === CaptureAnnotationKind.PromptIntent) {
    return {
      itemCount: answers.labels.length,
      unclearCount: answers.labels.filter(
        ({ intent }) => intent === PromptIntent.Unclear,
      ).length,
      rows: answers.labels.map(({ turnId, intent, scope, quote }) => ({
        subjectKey: toCaptureKey({
          kind: CaptureEvidenceKeyKind.Event,
          id: turnId,
        }),
        itemKey: null,
        rangeStart: null,
        rangeEnd: null,
        value: { intent, scope },
        quote,
      })),
    };
  }

  return {
    itemCount: answers.windows.reduce(
      (count, { items }) => count + items.length,
      0,
    ),
    unclearCount: answers.windows.filter(
      ({ outcome }) => outcome !== RecordingObservationWindowOutcome.Observed,
    ).length,
    rows: toObservationRows(answers.windows),
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Guarded on running, so a replayed write after completion adds nothing.
/** Complete a labelling run and write its rows in one transaction. */
export async function writeAnnotationRun({
  runId,
  modelId,
  database = db,
  ...answers
}: WriteAnnotationRunInput): Promise<void> {
  const { itemCount, unclearCount, rows } = toRunContents(answers);
  await database.transaction(async (transaction) => {
    const [run] = await transaction
      .update(captureAnnotationRun)
      .set({
        status: CaptureAnnotationRunStatus.Completed,
        modelId,
        itemCount,
        unclearCount,
        completedAt: new Date(),
      })
      .where(
        and(
          eq(captureAnnotationRun.id, runId),
          eq(captureAnnotationRun.status, CaptureAnnotationRunStatus.Running),
        ),
      )
      .returning({
        scopeId: captureAnnotationRun.scopeId,
        sessionRecordId: captureAnnotationRun.sessionRecordId,
        kind: captureAnnotationRun.kind,
        version: captureAnnotationRun.version,
      });
    if (!run || rows.length === 0) return;

    await transaction.insert(captureAnnotation).values(
      rows.map((row) => ({
        ...row,
        id: crypto.randomUUID(),
        scopeId: run.scopeId,
        sessionRecordId: run.sessionRecordId,
        runId,
        kind: run.kind,
        producer: CaptureAnnotationProducer.Model,
        version: run.version,
        metricName: null,
        valueNumeric: null,
      })),
    );
  });
}
