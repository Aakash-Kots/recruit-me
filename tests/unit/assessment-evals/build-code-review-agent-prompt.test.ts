import { describe, expect, test } from "vitest";
import {
  CODE_REVIEW_SCOPE_DIFF_PATH,
  CODE_REVIEW_UNTRUSTED_REPO_LINE,
} from "@/lib/constants/code-review";
import { CODE_QUALITY_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { CodeQualityDimension } from "@/lib/enums/assessment-evals";
import { buildCodeReviewAgentPrompt } from "@/lib/helpers/assessment-evals/build-code-review-agent-prompt";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const INPUT = {
  briefTitle: "Rate-limited job queue",
  briefBody: "Build a queue that refuses work over its limit.",
  baselineSha: "b".repeat(40),
  headSha: "f".repeat(40),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCodeReviewAgentPrompt", () => {
  test("puts the contract version, every dimension and the untrusted line in the system prompt", () => {
    const { system } = buildCodeReviewAgentPrompt(INPUT);
    expect(system).toContain(`evaluation contract v${CODE_QUALITY_PROMPT_VERSION}`);
    for (const key of Object.values(CodeQualityDimension)) expect(system).toContain(`key: ${key}`);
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
});
