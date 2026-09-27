import { describe, expect, test } from "vitest";
import {
  AssessmentSessionEventKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { shouldRecordWorkbenchPrompts } from "@/lib/helpers/workbench/should-record-workbench-prompts";
import type { SessionEventInput } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OCCURRED_AT = "2026-09-26T10:00:00.000Z";

const PROMPT_EVENT: SessionEventInput = {
  kind: AssessmentSessionEventKind.PromptSubmitted,
  clientEventId: "5d3f1c2a-8b4e-4f6a-9c1d-2e3f4a5b6c7d",
  occurredAt: OCCURRED_AT,
  worktreeId: "wt_1",
  agentSessionId: "ags_1",
  payload: {
    text: "add a rate limit",
    textTruncated: false,
    charCount: 16,
    wordCount: 4,
    composeMs: 3_000,
    pastedCharCount: 0,
  },
};

const PERMISSION_EVENT: SessionEventInput = {
  kind: AssessmentSessionEventKind.AgentPermissionRequested,
  clientEventId: "6e4a2d3b-9c5f-4a7b-8d2e-3f4a5b6c7d8e",
  occurredAt: OCCURRED_AT,
  worktreeId: "wt_1",
  agentSessionId: "ags_1",
  payload: { toolName: "Bash", toolKind: WorkbenchToolKind.Bash },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("shouldRecordWorkbenchPrompts", () => {
  test("an accepted write carrying a prompt records", () => {
    expect(
      shouldRecordWorkbenchPrompts({
        acceptedCount: 1,
        events: [PERMISSION_EVENT, PROMPT_EVENT],
      }),
    ).toBe(true);
  });

  test("an accepted write with no prompt skips", () => {
    expect(
      shouldRecordWorkbenchPrompts({ acceptedCount: 1, events: [PERMISSION_EVENT] }),
    ).toBe(false);
  });

  test("a fully duplicate write skips even with a prompt", () => {
    expect(
      shouldRecordWorkbenchPrompts({ acceptedCount: 0, events: [PROMPT_EVENT] }),
    ).toBe(false);
  });
});
