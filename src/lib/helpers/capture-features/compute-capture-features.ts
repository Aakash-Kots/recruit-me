import { CAPTURE_ANNOTATION_NAMESPACE } from "@/lib/constants/capture";
import {
  CaptureAnnotationKind,
  CaptureAnnotationProducer,
  type CaptureCapability,
} from "@/lib/enums/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { CODE_CHANGE_FEATURES } from "@/lib/helpers/capture-features/code-change-features";
import { SESSION_FEATURES } from "@/lib/helpers/capture-features/session-features";
import { SPAN_FEATURES } from "@/lib/helpers/capture-features/span-features";
import { TURN_FEATURES } from "@/lib/helpers/capture-features/turn-features";
import type {
  CaptureAnnotationRow,
  CaptureFeature,
  CaptureRowSet,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComputeCaptureFeaturesInput = {
  scopeId: string;
  rows: CaptureRowSet;
  /** Every capability any of the scope's streams has. */
  capabilities: readonly CaptureCapability[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CAPTURE_FEATURES: readonly CaptureFeature[] = [
  ...TURN_FEATURES,
  ...SPAN_FEATURES,
  ...SESSION_FEATURES,
  ...CODE_CHANGE_FEATURES,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// No row means no stream could see the metric; a null value means one could but
// its denominator is empty. Readers tell the two apart by the row's presence.
/** Compute every live rule metric the scope's streams can see, one annotation row each. */
export async function computeCaptureFeatures({
  scopeId,
  rows,
  capabilities,
}: ComputeCaptureFeaturesInput): Promise<CaptureAnnotationRow[]> {
  const annotations = await Promise.all(
    CAPTURE_FEATURES.filter(({ requires }) =>
      capabilities.includes(requires),
    ).map(async ({ name, version, compute }): Promise<CaptureAnnotationRow> => {
      const value = compute(rows);
      return {
        id: await toCaptureRowId({
          namespace: CAPTURE_ANNOTATION_NAMESPACE,
          parts: [scopeId, CaptureAnnotationKind.Metric, name, String(version)],
        }),
        scopeId,
        subjectKey: null,
        kind: CaptureAnnotationKind.Metric,
        producer: CaptureAnnotationProducer.Rule,
        version,
        metricName: name,
        valueNumeric: typeof value === "number" ? value : null,
        value: typeof value === "object" ? value : null,
      };
    }),
  );
  return annotations.toSorted((left, right) => (left.id < right.id ? -1 : 1));
}
