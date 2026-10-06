import { CaptureMetricName } from "@/lib/enums/capture";
import { subagentTypeCountsSchema } from "@/lib/schemas";
import type {
  CaptureAnnotationRow,
  StoredCaptureRow,
} from "@/lib/types/capture";
import type { CaptureMetricValues } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MetricAnnotationRow = StoredCaptureRow<
  Pick<
    CaptureAnnotationRow,
    "metricName" | "version" | "valueNumeric" | "value"
  >
>;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A record freezes one version per metric, but taking the newest keeps a
// reader honest if a rebuild ever writes two.
/** A record's rule metric rows as one value per metric name; a name with no row stays absent. */
export function toCaptureMetricValues(
  rows: readonly MetricAnnotationRow[],
): CaptureMetricValues {
  const rowsByName = Map.groupBy(rows, ({ metricName }) => metricName);
  return Object.values(CaptureMetricName).reduce<CaptureMetricValues>(
    (values, name) => {
      const newest = rowsByName
        .get(name)
        ?.toSorted((left, right) => right.version - left.version)[0];
      if (newest === undefined) return values;
      if (name === CaptureMetricName.SubagentTypeCounts) {
        return {
          ...values,
          [name]: subagentTypeCountsSchema.safeParse(newest.value).data ?? null,
        };
      }
      return { ...values, [name]: newest.valueNumeric };
    },
    {},
  );
}
