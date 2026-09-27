import { describe, expect, test } from "vitest";
import { ASSESSMENT_BRIEF_UNTITLED_TITLE } from "@/lib/constants/assessments";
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
      assessBriefReadiness({ title: "", body: "", roleCount: 0 }).map(
        (item) => item.check,
      ),
    ).toEqual(Object.values(BriefReadinessCheck));
  });

  test("meets every check for a complete brief on a role", () => {
    expect(
      metChecks({
        title: "Job queue",
        body: "## What to build\nA queue.\n## What to submit\nA PR.\n## What we'll look at\nTests.",
        roleCount: 1,
      }),
    ).toEqual(Object.values(BriefReadinessCheck));
  });

  test("does not count the placeholder title", () => {
    expect(
      metChecks({ title: ASSESSMENT_BRIEF_UNTITLED_TITLE, body: "", roleCount: 0 }),
    ).toEqual([]);
  });

  test("counts a body without headings as saying what to build", () => {
    expect(
      metChecks({ title: "", body: "Build a queue.", roleCount: 0 }),
    ).toEqual([BriefReadinessCheck.WhatToBuild]);
  });

  test("does not count an empty section", () => {
    expect(
      metChecks({ title: "", body: "## What to submit\n\n", roleCount: 0 }),
    ).toEqual([]);
  });
});
