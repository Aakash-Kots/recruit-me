import { describe, expect, test } from "vitest";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { toCopilotLiveStatus } from "@/lib/helpers/copilot/to-copilot-live-status";
import type {
  CopilotTextMessageView,
  CopilotToolMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function step(
  ordinal: number,
  name: CopilotToolName,
  status: CopilotMessageStatus,
): CopilotToolMessageView {
  return {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal,
    status,
    callId: `call_${ordinal}`,
    name,
    args: {},
    result: status === CopilotMessageStatus.Streaming ? null : "{}",
    truncated: false,
    isError: false,
    action: null,
  };
}

function segment(
  ordinal: number,
  status: CopilotMessageStatus,
  text: string,
): CopilotTextMessageView {
  return {
    kind: CopilotMessagePayloadKind.Text,
    ordinal,
    status,
    text,
    durationMs: null,
    failure: null,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotLiveStatus", () => {
  test("a turn with no rows yet is thinking", () => {
    expect(toCopilotLiveStatus({ steps: [], segments: [] })).toBe("Thinking…");
  });

  test("a call in flight names what it is doing", () => {
    expect(
      toCopilotLiveStatus({
        steps: [
          step(
            1,
            CopilotToolName.SearchWorkspace,
            CopilotMessageStatus.Completed,
          ),
          step(
            2,
            CopilotToolName.GetCandidateResume,
            CopilotMessageStatus.Streaming,
          ),
        ],
        segments: [],
      }),
    ).toBe("Reading a resume…");
  });

  test("between rounds, with every row settled, it is thinking", () => {
    expect(
      toCopilotLiveStatus({
        steps: [
          step(1, CopilotToolName.Compare, CopilotMessageStatus.Completed),
        ],
        segments: [segment(2, CopilotMessageStatus.Completed, "Here is…")],
      }),
    ).toBe("Thinking…");
  });

  test("a prose round with no text yet is thinking", () => {
    expect(
      toCopilotLiveStatus({
        steps: [],
        segments: [segment(1, CopilotMessageStatus.Streaming, "")],
      }),
    ).toBe("Thinking…");
  });

  test("hides once prose is streaming", () => {
    expect(
      toCopilotLiveStatus({
        steps: [],
        segments: [segment(1, CopilotMessageStatus.Streaming, "Priya")],
      }),
    ).toBeNull();
  });
});
