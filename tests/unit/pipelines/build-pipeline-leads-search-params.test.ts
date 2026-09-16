import { describe, expect, test } from "vitest";
import { PipelineLeadSort, PipelineLeadsSearchParam, PipelineLeadsView } from "@/lib/enums/pipelines";
import { buildPipelineLeadsSearchParams } from "@/lib/helpers/pipelines/build-pipeline-leads-search-params";
import { readPipelineLeadsUrlState } from "@/lib/helpers/pipelines/read-pipeline-leads-url-state";
import type { PipelineLeadsRawSearchParams, PipelineLeadsUrlState } from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors how the App Router hands a built search string back to the page as
// raw string-or-undefined params, so the round trip exercises both helpers.
function rawSearchParamsFrom(built: string): PipelineLeadsRawSearchParams {
  const params = new URLSearchParams(built);
  return {
    view: params.get(PipelineLeadsSearchParam.View) ?? undefined,
    stage: params.get(PipelineLeadsSearchParam.Stage) ?? undefined,
    lang: params.get(PipelineLeadsSearchParam.Lang) ?? undefined,
    query: params.get(PipelineLeadsSearchParam.Query) ?? undefined,
    sort: params.get(PipelineLeadsSearchParam.Sort) ?? undefined,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildPipelineLeadsSearchParams", () => {
  test("omits every param that is already the default", () => {
    const state: PipelineLeadsUrlState = { view: PipelineLeadsView.List, query: "", sort: PipelineLeadSort.DaysInStage };
    expect(buildPipelineLeadsSearchParams(state)).toBe("");
  });

  test("sets view, stage, lang, q and sort when they differ from the defaults", () => {
    const state: PipelineLeadsUrlState = {
      view: PipelineLeadsView.Board,
      query: "stage=call lang=go widget",
      sort: PipelineLeadSort.Name,
    };
    expect(buildPipelineLeadsSearchParams(state)).toBe("view=board&stage=call&lang=go&q=widget&sort=name");
  });

  test("round trips: reading the raw params built from a state returns that same normalized state", () => {
    const original: PipelineLeadsUrlState = {
      view: PipelineLeadsView.Board,
      query: "stage=call lang=go widget",
      sort: PipelineLeadSort.Name,
    };
    const built = buildPipelineLeadsSearchParams(original);
    const roundTripped = readPipelineLeadsUrlState(rawSearchParamsFrom(built));

    expect(roundTripped).toEqual(original);
  });
});
