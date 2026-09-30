import { describe, expect, test } from "vitest";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { renderCodeReviewAssessmentContext } from "@/lib/helpers/assessment-evals/render-code-review-assessment-context";
import type { CodeReviewAssessmentContext } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TAKE_HOME: CodeReviewAssessmentContext = {
  roleName: "Backend Engineer",
  stackTags: ["TypeScript", "Postgres"],
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  expectedHours: 4,
  startedAt: null,
  submittedAt: new Date("2026-09-30T12:00:00Z"),
  collectionReason: AssessmentCollectionReason.Submitted,
  environment: AssessmentEnvironment.Local,
  aiKeyProviders: [],
};

const TIMED: CodeReviewAssessmentContext = {
  ...TAKE_HOME,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 60,
  startedAt: new Date("2026-09-30T11:00:00Z"),
  submittedAt: new Date("2026-09-30T11:47:00Z"),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderCodeReviewAssessmentContext", () => {
  test("a take-home states the expected effort and the role and stack", () => {
    expect(renderCodeReviewAssessmentContext(TAKE_HOME)).toBe(
      [
        "<assessment>",
        "Role: Backend Engineer",
        "Stack: TypeScript, Postgres",
        "Format: Take-home, about 4 hours of expected effort; the candidate chose when to work.",
        "Environment: Their own machine.",
        "</assessment>",
      ].join("\n"),
    );
  });

  test("a timed attempt states its limit and the time used", () => {
    expect(renderCodeReviewAssessmentContext(TIMED)).toContain(
      "Format: Timed, 60-minute limit. They used 47m 00s.",
    );
  });

  test("a timed attempt with no start omits the time used", () => {
    const rendered = renderCodeReviewAssessmentContext({
      ...TIMED,
      startedAt: null,
    });
    expect(rendered).toContain("Format: Timed, 60-minute limit.\n");
    expect(rendered).not.toContain("They used");
  });

  test("only a time-up collection warns of a mid-change last commit", () => {
    expect(renderCodeReviewAssessmentContext(TIMED)).not.toContain(
      "time ran out",
    );
    expect(
      renderCodeReviewAssessmentContext({
        ...TIMED,
        collectionReason: AssessmentCollectionReason.TimeExpired,
      }),
    ).toContain("Collected automatically when time ran out");
  });

  test("an empty stack leaves the stack line out", () => {
    expect(
      renderCodeReviewAssessmentContext({ ...TAKE_HOME, stackTags: [] }),
    ).not.toContain("Stack:");
  });

  test("states only the AI help the platform knows about", () => {
    const keyed = renderCodeReviewAssessmentContext({
      ...TAKE_HOME,
      aiKeyProviders: [AiKeyProvider.Anthropic],
    });
    expect(keyed).toContain("The company gave them AI model keys.");
    expect(keyed).not.toContain("recorded");

    const instrumented = renderCodeReviewAssessmentContext({
      ...TAKE_HOME,
      environment: AssessmentEnvironment.OwnHarness,
    });
    expect(instrumented).toContain("Their AI agent activity was recorded.");
    expect(instrumented).not.toContain("AI model keys");
  });
});
