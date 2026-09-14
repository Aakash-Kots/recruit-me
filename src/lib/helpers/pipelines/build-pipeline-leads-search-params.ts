import {
  PipelineLeadFilterKey,
  PipelineLeadSort,
  PipelineLeadsSearchParam,
  PipelineLeadsView,
} from "@/lib/enums/pipelines";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { PipelineLeadsUrlState } from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PIPELINE_LEAD_FILTER_KEYS = Object.values(PipelineLeadFilterKey);

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Defaults are left out, so the plain pipeline URL stays the canonical link to
// the List view with nothing filtered.
/** The search string holding a pipeline page's view, filters and sort, without a leading `?`. */
export function buildPipelineLeadsSearchParams({
  view,
  query,
  sort,
}: PipelineLeadsUrlState): string {
  const parsed = parseFilterQuery({
    query,
    qualifierKeys: PIPELINE_LEAD_FILTER_KEYS,
  });
  const stageValues = parsed.qualifiers[PipelineLeadFilterKey.Stage] ?? [];
  const languageValues = parsed.qualifiers[PipelineLeadFilterKey.Lang] ?? [];

  const params = new URLSearchParams();
  if (view !== PipelineLeadsView.List) {
    params.set(PipelineLeadsSearchParam.View, view);
  }
  if (stageValues.length > 0) {
    params.set(PipelineLeadsSearchParam.Stage, stageValues.join(","));
  }
  if (languageValues.length > 0) {
    params.set(PipelineLeadsSearchParam.Lang, languageValues.join(","));
  }
  if (parsed.text.length > 0) {
    params.set(PipelineLeadsSearchParam.Query, parsed.text);
  }
  if (sort !== PipelineLeadSort.DaysInStage) {
    params.set(PipelineLeadsSearchParam.Sort, sort);
  }
  return params.toString();
}
