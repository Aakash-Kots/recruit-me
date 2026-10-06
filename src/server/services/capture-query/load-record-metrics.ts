import { and, eq, isNull } from "drizzle-orm";
import { CaptureAnnotationKind } from "@/lib/enums/capture";
import { toCaptureMetricValues } from "@/lib/helpers/capture-query/to-capture-metric-values";
import type { CaptureMetricValues } from "@/lib/types/capture-query";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { captureAnnotation } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRecordMetricsInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** A session record's frozen rule metrics by name, without loading the record itself. */
export async function loadRecordMetrics({
  sessionRecordId,
  database = dbRead,
}: LoadRecordMetricsInput): Promise<CaptureMetricValues> {
  const rows = await database
    .select({
      metricName: captureAnnotation.metricName,
      version: captureAnnotation.version,
      valueNumeric: captureAnnotation.valueNumeric,
      value: captureAnnotation.value,
    })
    .from(captureAnnotation)
    .where(
      and(
        eq(captureAnnotation.sessionRecordId, sessionRecordId),
        eq(captureAnnotation.kind, CaptureAnnotationKind.Metric),
        isNull(captureAnnotation.runId),
      ),
    );
  return toCaptureMetricValues(rows);
}
