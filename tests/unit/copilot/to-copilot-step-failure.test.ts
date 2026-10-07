import { describe, expect, test } from "vitest";
import {
  TOOL_ARGUMENTS_NOT_JSON_MESSAGE,
  TOOL_INVALID_ARGUMENTS_PREFIX,
} from "@/lib/constants/ai";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotStepFailure,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { toCopilotStepFailure } from "@/lib/helpers/copilot/to-copilot-step-failure";
import type { CopilotToolMessageView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function step(
  overrides: Partial<CopilotToolMessageView>,
): CopilotToolMessageView {
  return {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal: 1,
    status: CopilotMessageStatus.Completed,
    callId: "call_1",
    name: CopilotToolName.GetCandidateResume,
    args: { candidateProfileId: "c1" },
    result: "{}",
    truncated: false,
    isError: false,
    action: null,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotStepFailure", () => {
  test("a call that returned is no failure", () => {
    expect(toCopilotStepFailure(step({}))).toBe(CopilotStepFailure.None);
  });

  test("a call still in flight is no failure", () => {
    expect(
      toCopilotStepFailure(
        step({ status: CopilotMessageStatus.Streaming, result: null }),
      ),
    ).toBe(CopilotStepFailure.None);
  });

  test("arguments that were not JSON are the model correcting itself", () => {
    expect(
      toCopilotStepFailure(
        step({ isError: true, result: TOOL_ARGUMENTS_NOT_JSON_MESSAGE }),
      ),
    ).toBe(CopilotStepFailure.SelfCorrected);
  });

  test("arguments the schema rejected are the model correcting itself", () => {
    expect(
      toCopilotStepFailure(
        step({
          isError: true,
          result: `${TOOL_INVALID_ARGUMENTS_PREFIX}✖ Invalid UUID\n  → at candidateProfileId`,
        }),
      ),
    ).toBe(CopilotStepFailure.SelfCorrected);
  });

  test("an error the tool threw is a domain failure", () => {
    expect(
      toCopilotStepFailure(
        step({
          isError: true,
          result:
            '{"error":{"code":"NOT_FOUND","message":"No such candidate"}}',
        }),
      ),
    ).toBe(CopilotStepFailure.Domain);
  });

  test("a call the turn died before answering is a domain failure", () => {
    expect(
      toCopilotStepFailure(
        step({ status: CopilotMessageStatus.Failed, result: null }),
      ),
    ).toBe(CopilotStepFailure.Domain);
  });
});
