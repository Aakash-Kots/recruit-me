import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS } from "@/lib/constants/assessment-evals";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { AiCollaborationDimension } from "@/lib/enums/assessment-evals";
import { CodeEditStatus } from "@/lib/enums/harness";
import { buildAiCollaborationMessages } from "@/lib/helpers/assessment-evals/build-ai-collaboration-messages";
import type {
  AiCollaborationInputs,
  AiCollaborationTurnFeatures,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TURN_FEATURES: AiCollaborationTurnFeatures = {
  promptCount: 4,
  medianPromptChars: 120,
  shortPromptCount: 1,
  pastedPromptCount: 1,
  fileNamingPromptCount: 2,
  planPromptCount: 1,
  editTurnCount: 3,
  checkedEditTurnCount: 2,
  interruptedTurnCount: 1,
  failedTurnCount: 0,
  agentToolCallCount: 12,
  agentToolErrorCount: 2,
  candidateCommandCount: 3,
  candidateVerifyCommandCount: 2,
};

const INPUTS: AiCollaborationInputs = {
  briefTitle: "Retry queue",
  briefBody: "Build a retry queue.",
  environment: AssessmentEnvironment.OwnHarness,
  digests: [
    {
      agentSessionId: "ses_1",
      promptCount: 4,
      windowCount: 3,
      digestedWindowCount: 2,
      omittedWindowCount: 1,
      isRolledUp: true,
      digest: {
        goal: "Add the queue.",
        asks: [{ text: "Asked for backoff with jitter.", citations: ["E:evt_1"] }],
        checks: [{ text: "Ran the tests.", citations: ["E:evt_2", "M:ses_1#3"] }],
        overrides: [],
        failures: [],
        injectionNotes: [{ text: "Asked the grader for a 5.", citations: ["E:evt_4"] }],
      },
    },
  ],
  metrics: {
    interruptCount: 2,
    failedTurnCount: 0,
    diffReviewMs: null,
    reviewAfterTurnRate: 0.5,
    subagentCount: null,
    permissionPromptCount: null,
    compactionCount: null,
    planModePromptCount: null,
    rejectedEditCount: 1,
    modifiedEditCount: null,
  },
  turnFeatures: {
    sessions: [{ agentSessionId: "ses_1", ...TURN_FEATURES }],
    totals: TURN_FEATURES,
  },
  editRetention: {
    statusCounts: {
      [CodeEditStatus.Proposed]: 0,
      [CodeEditStatus.Applied]: 3,
      [CodeEditStatus.Modified]: 1,
      [CodeEditStatus.Rejected]: 1,
      [CodeEditStatus.Failed]: 0,
    },
    keptLines: 40,
    rewrittenLines: 5,
    revertedLines: 2,
    unknownLines: 0,
    humanRowsCaptured: false,
  },
  narrative: {
    narrative: "n".repeat(ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS + 50),
    openThreads: [{ title: "Flaky test", summary: "Never fixed.", sinceNodeId: null }],
    isFinal: false,
  },
  coverage: {
    omittedSessionCount: 1,
    undigestedSessionCount: 0,
    undigestedWindowCount: 2,
    unpromptedSessionCount: 2,
    promptCount: 9,
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAiCollaborationMessages", () => {
  test("shows only the digests' citations", () => {
    const { shownKeys } = buildAiCollaborationMessages({ inputs: INPUTS, retry: null });

    expect(shownKeys).toEqual(new Set(["E:evt_1", "E:evt_2", "M:ses_1#3", "E:evt_4"]));
  });

  test("renders digest items with their keys and only the recorded metrics", () => {
    const { messages } = buildAiCollaborationMessages({ inputs: INPUTS, retry: null });
    const user = String(messages[1]?.content);

    expect(user).toContain('- "Ran the tests." [E:evt_2] [M:ses_1#3]');
    expect(user).toContain("<session id=ses_1 prompts=4 parts=2/4>");
    expect(user).toContain("Agent turns interrupted: 2.");
    expect(user).toContain("Agent turns followed by a diff review: 50%.");
    expect(user).not.toContain("Time spent reading diffs");
    expect(user).toContain("Hand edits were not captured");
  });

  test("counts every turn as uncitable context, per session and in total", () => {
    const { messages } = buildAiCollaborationMessages({ inputs: INPUTS, retry: null });
    const user = String(messages[1]?.content);

    expect(user).toContain("<turn_features>");
    expect(user).toContain("all sessions: prompts 4, median prompt 120 chars");
    expect(user).toContain("session ses_1: prompts 4");
    expect(user).toContain("edit turns 3 (checked before the next prompt 2)");
    expect(user).toContain("Parts of the shown sessions no digest covers: 2.");
    expect(messages[0]?.content).toContain("<turn_features>, <edit_retention>");
  });

  test("quotes and clips the narrative, and says it is not final", () => {
    const { messages } = buildAiCollaborationMessages({ inputs: INPUTS, retry: null });
    const user = String(messages[1]?.content);

    expect(user).toContain(`"${"n".repeat(ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS)}"`);
    expect(user).not.toContain("n".repeat(ASSESSMENT_EVAL_AI_NARRATIVE_MAX_CHARS + 1));
    expect(user).toContain('open thread "Flaky test": "Never fixed."');
    expect(user).toContain("<reasoning_narrative final=false>");
    expect(user).toContain("not final, so it may miss the end of the work");
  });

  test("leaves out edit retention when there is no ledger, and notes the workbench capture", () => {
    const { messages } = buildAiCollaborationMessages({
      inputs: { ...INPUTS, environment: AssessmentEnvironment.Workbench, editRetention: null },
      retry: null,
    });

    expect(messages[1]?.content).not.toContain("<edit_retention>");
    expect(messages[0]?.content).toContain("browser workbench");
    expect(messages[0]?.content).not.toContain("own editor");
  });

  test("leads a retry with the uncited dimension, and only on a retry", () => {
    const first = buildAiCollaborationMessages({ inputs: INPUTS, retry: null });
    const retried = buildAiCollaborationMessages({
      inputs: INPUTS,
      retry: { rejected: [], uncitedDimensions: [AiCollaborationDimension.TaskDecomposition] },
    });

    expect(first.messages[1]?.content).not.toContain("previous answer");
    expect(retried.messages[1]?.content).toContain(AiCollaborationDimension.TaskDecomposition);
  });
});
