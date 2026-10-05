import { and, eq } from "drizzle-orm";
import {
  CaptureAnnotationProducer,
  CaptureAnnotationRunStatus,
  PromptIntent,
} from "@/lib/enums/capture";
import { toCaptureEvidenceKey } from "@/lib/helpers/capture/to-capture-evidence-key";
import type { VerifiedPromptIntentLabel } from "@/lib/types/capture-annotations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotation, captureAnnotationRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteAnnotationRunInput = {
  runId: string;
  labels: readonly VerifiedPromptIntentLabel[];
  /** The model that served the run; null when it had nothing to label. */
  modelId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Guarded on running, so a replayed write after completion adds nothing.
/** Complete a labelling run and write its labels, one row per prompt, in one transaction. */
export async function writeAnnotationRun({
  runId,
  labels,
  modelId,
  database = db,
}: WriteAnnotationRunInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const [run] = await transaction
      .update(captureAnnotationRun)
      .set({
        status: CaptureAnnotationRunStatus.Completed,
        modelId,
        itemCount: labels.length,
        unclearCount: labels.filter(
          ({ intent }) => intent === PromptIntent.Unclear,
        ).length,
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
    if (!run || labels.length === 0) return;

    await transaction.insert(captureAnnotation).values(
      labels.map(({ turnId, intent, scope, quote }) => ({
        id: crypto.randomUUID(),
        scopeId: run.scopeId,
        sessionRecordId: run.sessionRecordId,
        runId,
        subjectKey: toCaptureEvidenceKey(turnId),
        kind: run.kind,
        producer: CaptureAnnotationProducer.Model,
        version: run.version,
        metricName: null,
        valueNumeric: null,
        value: { intent, scope },
        quote,
      })),
    );
  });
}
