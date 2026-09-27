import { BriefCohortSortKey } from "@/lib/enums/assessment-evals";
import { BriefInsightsSearchParam } from "@/lib/enums/assessments";
import type { BriefInsightsUrlState } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Defaults are left out, so the plain Insights URL stays the canonical link to
// every version, the default segment and newest collected first.
/** The search string holding a brief Insights tab's state, without a leading `?`. */
export function buildBriefInsightsSearchParams({
  version,
  segment,
  sort,
}: BriefInsightsUrlState): string {
  const params = new URLSearchParams();
  if (version !== null) {
    params.set(BriefInsightsSearchParam.Version, String(version));
  }
  if (segment !== null) {
    params.set(BriefInsightsSearchParam.Segment, segment);
  }
  if (sort.key === BriefCohortSortKey.Eval) {
    params.set(BriefInsightsSearchParam.Sort, sort.eval);
  } else if (sort.key === BriefCohortSortKey.Name) {
    params.set(BriefInsightsSearchParam.Sort, sort.key);
  }
  return params.toString();
}
