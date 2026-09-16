import { describe, expect, test } from "vitest";
import { PipelineLeadSort, PipelineLeadsView } from "@/lib/enums/pipelines";
import { readPipelineLeadsUrlState } from "@/lib/helpers/pipelines/read-pipeline-leads-url-state";
import type { PipelineLeadsRawSearchParams } from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRawSearchParamsInput = Partial<PipelineLeadsRawSearchParams>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRawSearchParams(overrides: BuildRawSearchParamsInput = {}): PipelineLeadsRawSearchParams {
  return {
    view: undefined,
    stage: undefined,
    lang: undefined,
    query: undefined,
    sort: undefined,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readPipelineLeadsUrlState", () => {
  test("all params undefined falls back to List, an empty query, and DaysInStage", () => {
    expect(readPipelineLeadsUrlState(buildRawSearchParams())).toEqual({
      view: PipelineLeadsView.List,
      query: "",
      sort: PipelineLeadSort.DaysInStage,
    });
  });

  test("an unrecognized view falls back to List", () => {
    const state = readPipelineLeadsUrlState(buildRawSearchParams({ view: "bogus" }));
    expect(state.view).toBe(PipelineLeadsView.List);
  });

  test("an unrecognized sort falls back to DaysInStage", () => {
    const state = readPipelineLeadsUrlState(buildRawSearchParams({ sort: "bogus" }));
    expect(state.sort).toBe(PipelineLeadSort.DaysInStage);
  });

  test("stage, lang and query compose into one filter box string", () => {
    const state = readPipelineLeadsUrlState(
      buildRawSearchParams({ stage: "a,b", lang: "go", query: "text" }),
    );
    expect(state.query).toBe("stage=a,b lang=go text");
  });

  test("a half-typed stage= is omitted from the composed query", () => {
    const state = readPipelineLeadsUrlState(buildRawSearchParams({ stage: "", lang: "go" }));
    expect(state.query).toBe("lang=go");
  });
});
