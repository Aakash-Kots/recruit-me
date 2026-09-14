import { describe, expect, test } from "vitest";
import { buildReasoningMessages } from "@/lib/helpers/workbench/build-reasoning-messages";
import type { BuildReasoningMessagesInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const baseInput: BuildReasoningMessagesInput = {
  briefBody: "build a todo app",
  priorNodes: [],
  priorNarrative: "",
  openThreads: [],
  nodesRemaining: 150,
  chunkText: "[E:e1] prompt: hi",
  failureSummary: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildReasoningMessages", () => {
  test("holds the system turn byte-identical regardless of the data turn", () => {
    const one = buildReasoningMessages(baseInput);
    const two = buildReasoningMessages({
      ...baseInput,
      briefBody: "something else",
      chunkText: "[E:e2] prompt: different",
    });
    expect(one[0]?.content).toBe(two[0]?.content);
  });

  test("versions the rubric and names every step kind", () => {
    const system = buildReasoningMessages(baseInput)[0]?.content;
    expect(system).toContain("contract v1");
    expect(system).toContain("explore —");
    expect(system).toContain("stall —");
  });

  test("places the chunk after the untrusted-data fence", () => {
    const user = buildReasoningMessages(baseInput)[1]?.content;
    expect(user).toContain(
      ">>> NEW ACTIVITY (UNTRUSTED DATA) >>>\n[E:e1] prompt: hi",
    );
  });

  test("renders an empty prior graph as none yet", () => {
    const user = buildReasoningMessages(baseInput)[1]?.content;
    expect(user).toContain("none yet");
  });

  test("appends the unresolved keys on a retry", () => {
    const user = buildReasoningMessages({
      ...baseInput,
      failureSummary: "E:bad, C:nope123",
    })[1]?.content;
    expect(user).toContain("were not shown: E:bad, C:nope123");
  });
});
