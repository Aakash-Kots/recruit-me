import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  BriefCohortSortKey,
} from "@/lib/enums/assessment-evals";
import { BriefCohortSegment } from "@/lib/enums/assessments";
import { buildBriefInsightsSearchParams } from "@/lib/helpers/assessments/build-brief-insights-search-params";
import { readBriefInsightsUrlState } from "@/lib/helpers/assessments/read-brief-insights-url-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readBriefInsightsUrlState", () => {
  test("falls back to every version, the default segment and newest collected", () => {
    expect(
      readBriefInsightsUrlState({
        version: undefined,
        segment: undefined,
        sort: undefined,
      }),
    ).toEqual({
      version: null,
      segment: null,
      sort: { key: BriefCohortSortKey.Collected },
    });
  });

  test("ignores a version that is not a positive whole number, and unknown values", () => {
    for (const version of ["0", "-2", "1.5", "all", ""]) {
      expect(
        readBriefInsightsUrlState({ version, segment: "nope", sort: "nope" }),
      ).toEqual({
        version: null,
        segment: null,
        sort: { key: BriefCohortSortKey.Collected },
      });
    }
  });

  test("reads a version, a segment, a name sort and an eval sort", () => {
    expect(
      readBriefInsightsUrlState({
        version: "3",
        segment: BriefCohortSegment.DidNotFinish,
        sort: BriefCohortSortKey.Name,
      }),
    ).toEqual({
      version: 3,
      segment: BriefCohortSegment.DidNotFinish,
      sort: { key: BriefCohortSortKey.Name },
    });
    expect(
      readBriefInsightsUrlState({
        version: undefined,
        segment: undefined,
        sort: AssessmentEval.Code,
      }).sort,
    ).toEqual({ key: BriefCohortSortKey.Eval, eval: AssessmentEval.Code });
  });
});

describe("buildBriefInsightsSearchParams", () => {
  test("leaves every default out", () => {
    expect(
      buildBriefInsightsSearchParams({
        version: null,
        segment: null,
        sort: { key: BriefCohortSortKey.Collected },
      }),
    ).toBe("");
  });

  test("round-trips through the reader", () => {
    const urlState = {
      version: 2,
      segment: BriefCohortSegment.InProgress,
      sort: {
        key: BriefCohortSortKey.Eval,
        eval: AssessmentEval.AiCollaboration,
      },
    } as const;
    const params = new URLSearchParams(
      buildBriefInsightsSearchParams(urlState),
    );

    expect(
      readBriefInsightsUrlState({
        version: params.get("version") ?? undefined,
        segment: params.get("segment") ?? undefined,
        sort: params.get("sort") ?? undefined,
      }),
    ).toEqual(urlState);
  });
});
