import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_UNTITLED_TITLE } from "@/lib/constants/assessments";
import { BriefReadinessCheck } from "@/lib/enums/assessments";
import { assessBriefReadiness } from "@/lib/helpers/assessments/assess-brief-readiness";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The checks a brief meets, in checklist order. */
function metChecks(
  input: Parameters<typeof assessBriefReadiness>[0],
): BriefReadinessCheck[] {
  return assessBriefReadiness(input)
    .filter((item) => item.isMet)
    .map((item) => item.check);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assessBriefReadiness", () => {
  test("lists every check in order", () => {
    expect(
      assessBriefReadiness({ title: "", body: "" }).map(
        (item) => item.check,
      ),
    ).toEqual(Object.values(BriefReadinessCheck));
  });

  test("meets every check for a complete brief", () => {
    expect(
      metChecks({
        title: "Job queue",
        body: "## What to build\nA queue.\n## What to submit\nA PR.\n## What we'll look at\nTests.",
      }),
    ).toEqual(Object.values(BriefReadinessCheck));
  });

  test("does not count the placeholder title", () => {
    expect(
      metChecks({ title: ROLE_ASSESSMENT_UNTITLED_TITLE, body: "" }),
    ).toEqual([]);
  });

  test("counts a body without headings as saying what to build", () => {
    expect(
      metChecks({ title: "", body: "Build a queue." }),
    ).toEqual([BriefReadinessCheck.WhatToBuild]);
  });

  test("does not count an empty section", () => {
    expect(
      metChecks({ title: "", body: "## What to submit\n\n" }),
    ).toEqual([]);
  });
});
