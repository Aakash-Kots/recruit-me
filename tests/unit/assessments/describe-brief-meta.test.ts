import { describe, expect, test } from "vitest";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { describeBriefMeta } from "@/lib/helpers/assessments/describe-brief-meta";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

// Midday UTC, so the calendar date is the same in every zone the suite runs in.
const BRIEF: AssessmentBriefSummary = {
  id: "brief-1",
  title: "Build a rate-limited job queue",
  status: AssessmentBriefStatus.Active,
  stackTags: ["TypeScript"],
  templateRepositoryFullName: null,
  version: 3,
  firstIssuedAt: null,
  updatedAt: new Date("2026-09-12T12:00:00Z"),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeBriefMeta", () => {
  test("lists the version and update date", () => {
    expect(describeBriefMeta(BRIEF)).toEqual(["v3", "updated Sep 12, 2026"]);
  });
});
