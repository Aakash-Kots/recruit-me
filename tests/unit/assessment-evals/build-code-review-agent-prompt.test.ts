import { describe, expect, test } from "vitest";
import {
  CODE_REVIEW_SCOPE_DIFF_PATH,
  CODE_REVIEW_UNTRUSTED_REPO_LINE,
} from "@/lib/constants/code-review";
import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { CodeDimension } from "@/lib/enums/assessment-evals";
import {
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { buildCodeReviewAgentPrompt } from "@/lib/helpers/assessment-evals/build-code-review-agent-prompt";
import type { BuildCodeReviewAgentPromptInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const INPUT: BuildCodeReviewAgentPromptInput = {
  briefTitle: "Rate-limited job queue",
  briefBody: "Build a queue that refuses work over its limit.",
  successCriteria: null,
  baselineSha: "b".repeat(40),
  headSha: "f".repeat(40),
  assessment: {
    roleName: "Backend Engineer",
    stackTags: ["TypeScript"],
    format: AssessmentFormat.Timed,
    timeLimitMinutes: 90,
    expectedHours: 2,
    startedAt: new Date("2026-09-30T10:00:00Z"),
    submittedAt: new Date("2026-09-30T11:30:00Z"),
    collectionReason: AssessmentCollectionReason.TimeExpired,
    environment: AssessmentEnvironment.Local,
    aiKeyProviders: [],
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCodeReviewAgentPrompt", () => {
  test("puts the contract version, every dimension and the untrusted line in the system prompt", () => {
    const { system } = buildCodeReviewAgentPrompt(INPUT);
    expect(system).toContain(
      `evaluation contract v${CODE_EVAL_PROMPT_VERSION}`,
    );
    for (const key of Object.values(CodeDimension))
      expect(system).toContain(`key: ${key}`);
    expect(system).toContain(CODE_REVIEW_UNTRUSTED_REPO_LINE);
    expect(system).toContain(INPUT.baselineSha);
    expect(system).toContain(CODE_REVIEW_SCOPE_DIFF_PATH);
  });

  test("keeps the brief out of the user turn", () => {
    const { user } = buildCodeReviewAgentPrompt(INPUT);
    expect(user).toContain(INPUT.headSha);
    expect(user).not.toContain(INPUT.briefTitle);
    expect(user).not.toContain(INPUT.briefBody);
  });

  test("puts the calibration, the tight length rules and the answer schema in the system prompt", () => {
    const { system } = buildCodeReviewAgentPrompt(INPUT);
    expect(system).not.toContain("take-home");
    expect(system).toContain("Never mark down scope left unbuilt");
    expect(system).toContain("List at most 3 strengths and at most 3 concerns");
    expect(system).toContain("one verdict sentence of at most 20 words");
    expect(system).not.toContain("at most two short sentences");
    expect(system).toContain("reply with exactly one ```json block");
    expect(system).toContain('"maxLength":320');
  });

  test("opens the user turn with the assessment's conditions", () => {
    const { user } = buildCodeReviewAgentPrompt(INPUT);
    expect(user.startsWith("<assessment>")).toBe(true);
    expect(user).toContain("Format: Timed, 90-minute limit.");
    expect(user).toContain("Collected automatically when time ran out");
  });

  test("leaves criteria out entirely when none are pinned", () => {
    const { system } = buildCodeReviewAgentPrompt(INPUT);
    expect(system).not.toContain("<success_criteria>");
    expect(system).not.toContain("Success criteria rules:");
    expect(system).not.toContain('"criteria"');
  });

  test("lists pinned criteria with their rules and asks for them in the answer", () => {
    const { system, user } = buildCodeReviewAgentPrompt({
      ...INPUT,
      successCriteria: [
        {
          id: "C1",
          text: "Refuses work over the limit.",
          priority: SuccessCriterionPriority.Must,
        },
        {
          id: "C2",
          text: "Jobs retry.",
          priority: SuccessCriterionPriority.Nice,
        },
      ],
    });
    expect(system).toContain("[C1] (must) Refuses work over the limit.");
    expect(system).toContain("[C2] (nice) Jobs retry.");
    expect(system).toContain("missed and not_applicable cite nothing");
    expect(system).toContain('"criteria"');
    expect(system.indexOf("Success criteria rules:")).toBeGreaterThan(
      system.indexOf("Every dimension, strength and concern cites"),
    );
    expect(user).not.toContain("Refuses work over the limit.");
  });
});
