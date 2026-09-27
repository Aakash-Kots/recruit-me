import { AssessmentEval, BriefCohortSortKey } from "@/lib/enums/assessment-evals";
import { BriefCohortSegment } from "@/lib/enums/assessments";
import type { BriefCohortSort } from "@/lib/types/assessment-evals";
import type {
  BriefInsightsRawSearchParams,
  BriefInsightsUrlState,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// `?sort=` holds an eval's own value for an eval sort, since the key alone would
// not say which eval.
/** Read a cohort table sort off its search param value, defaulting to newest collected. */
function readBriefCohortSort(value: string | undefined): BriefCohortSort {
  const sortEval = Object.values(AssessmentEval).find((entry) => entry === value);
  if (sortEval !== undefined) return { key: BriefCohortSortKey.Eval, eval: sortEval };
  return value === BriefCohortSortKey.Name
    ? { key: BriefCohortSortKey.Name }
    : { key: BriefCohortSortKey.Collected };
}

// Unknown values fall back rather than erroring, so an old or hand-edited link
// still opens the tab.
/** A brief Insights tab's version, list segment and sort, read from its raw search params. */
export function readBriefInsightsUrlState({
  version,
  segment,
  sort,
}: BriefInsightsRawSearchParams): BriefInsightsUrlState {
  const parsedVersion = Number(version);

  return {
    version:
      Number.isSafeInteger(parsedVersion) && parsedVersion > 0 ? parsedVersion : null,
    segment: Object.values(BriefCohortSegment).find((entry) => entry === segment) ?? null,
    sort: readBriefCohortSort(sort),
  };
}
