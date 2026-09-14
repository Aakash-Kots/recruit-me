import {
  PipelineLeadFilterKey,
  PipelineLeadSort,
  PipelineLeadsView,
} from "@/lib/enums/pipelines";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type {
  PipelineLeadsRawSearchParams,
  PipelineLeadsUrlState,
} from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PIPELINE_LEAD_FILTER_KEYS = Object.values(PipelineLeadFilterKey);

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An unknown view or sort falls back to the default rather than erroring, so an
// old or hand-edited link still opens the page.
/** A pipeline page's view, filter box query and sort, read from its raw search params. */
export function readPipelineLeadsUrlState({
  view,
  stage,
  lang,
  query,
  sort,
}: PipelineLeadsRawSearchParams): PipelineLeadsUrlState {
  const rawQuery = [
    stage === undefined ? "" : `${PipelineLeadFilterKey.Stage}=${stage}`,
    lang === undefined ? "" : `${PipelineLeadFilterKey.Lang}=${lang}`,
    query ?? "",
  ].join(" ");

  return {
    view:
      Object.values(PipelineLeadsView).find((entry) => entry === view) ??
      PipelineLeadsView.List,
    query: formatFilterQuery({
      parsed: parseFilterQuery({
        query: rawQuery,
        qualifierKeys: PIPELINE_LEAD_FILTER_KEYS,
      }),
      qualifierKeys: PIPELINE_LEAD_FILTER_KEYS,
    }),
    sort:
      Object.values(PipelineLeadSort).find((entry) => entry === sort) ??
      PipelineLeadSort.DaysInStage,
  };
}
