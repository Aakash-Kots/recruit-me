import { CAPTURE_ANNOTATION_NAMESPACE } from "@/lib/constants/capture";
import {
  CaptureAnnotationKind,
  CaptureAnnotationProducer,
  type CaptureCapability,
} from "@/lib/enums/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { CODE_CHANGE_FEATURES } from "@/lib/helpers/capture-features/code-change-features";
import { HUMAN_ACTION_FEATURES } from "@/lib/helpers/capture-features/human-action-features";
import { RECORDING_FEATURES } from "@/lib/helpers/capture-features/recording-features";
import { SESSION_FEATURES } from "@/lib/helpers/capture-features/session-features";
import { SPAN_FEATURES } from "@/lib/helpers/capture-features/span-features";
import { TURN_FEATURES } from "@/lib/helpers/capture-features/turn-features";
import type {
  CaptureAnnotationRow,
  CaptureFeature,
  CaptureRowSet,
  CaptureScopeSpan,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComputeCaptureFeaturesInput = {
  scopeId: string;
  /** The record the values are frozen into; null for live values. */
  sessionRecordId: string | null;
  rows: CaptureRowSet;
  scopeSpan: CaptureScopeSpan;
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
  ...HUMAN_ACTION_FEATURES,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// No row means no stream could see the metric; a null value means one could but
// its denominator is empty. Readers tell the two apart by the row's presence.
/** Compute every rule metric the scope can see, one annotation row each, live or frozen into a record. */
export async function computeCaptureFeatures({
  scopeId,
  sessionRecordId,
  rows,
  scopeSpan,
  capabilities,
}: ComputeCaptureFeaturesInput): Promise<CaptureAnnotationRow[]> {
  // A scope that never recorded has no coverage rows, so it can't see a gap.
  const visibleFeatures = [
    ...CAPTURE_FEATURES.filter(({ requires }) =>
      capabilities.includes(requires),
    ),
    ...(rows.mediaCoverage.length > 0 ? RECORDING_FEATURES : []),
  ];
  const annotations = await Promise.all(
    visibleFeatures.map(
      async ({ name, version, compute }): Promise<CaptureAnnotationRow> => {
        const value = compute(rows, scopeSpan);
        const idParts = [
          scopeId,
          CaptureAnnotationKind.Metric,
          name,
          String(version),
        ];
        return {
          // A live id stays as it always was, so a recompute updates in place.
          id: await toCaptureRowId({
            namespace: CAPTURE_ANNOTATION_NAMESPACE,
            parts:
              sessionRecordId === null
                ? idParts
                : [...idParts, sessionRecordId],
          }),
          scopeId,
          sessionRecordId,
          runId: null,
          subjectKey: null,
          kind: CaptureAnnotationKind.Metric,
          producer: CaptureAnnotationProducer.Rule,
          version,
          metricName: name,
          valueNumeric: typeof value === "number" ? value : null,
          value: typeof value === "object" ? value : null,
          quote: null,
          rangeStart: null,
          rangeEnd: null,
          itemKey: null,
        };
      },
    ),
  );
  return annotations.toSorted((left, right) => (left.id < right.id ? -1 : 1));
}
