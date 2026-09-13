import { describe, expect, test } from "vitest";
import { pairPromptsToTranscript } from "@/lib/helpers/workbench/pair-prompts-to-transcript";
import type {
  PendingPromptCandidate,
  TranscriptUserPromptRow,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function promptAt(
  promptId: string,
  text: string,
  seconds: number,
): PendingPromptCandidate {
  return {
    promptId,
    text,
    occurredAt: new Date(seconds * 1000),
    msSincePreviousPrompt: null,
    msSincePreviousTurnEnd: null,
  };
}

function rowAt(
  ordinal: number,
  text: string,
  seconds: number,
): TranscriptUserPromptRow {
  return { ordinal, text, occurredAt: new Date(seconds * 1000) };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pairPromptsToTranscript", () => {
  test("pairs matching prompts in order and numbers them from one", () => {
    const paired = pairPromptsToTranscript({
      prompts: [promptAt("b", "second", 20), promptAt("a", "first", 10)],
      userPromptRows: [rowAt(5, "second", 20), rowAt(1, "first", 10)],
    });

    expect(paired).toEqual([
      expect.objectContaining({ promptId: "a", promptNumber: 1, ordinal: 1 }),
      expect.objectContaining({ promptId: "b", promptNumber: 2, ordinal: 5 }),
    ]);
  });

  test("steps over a transcript row whose telemetry event was lost", () => {
    const paired = pairPromptsToTranscript({
      prompts: [promptAt("a", "first", 10), promptAt("c", "third", 30)],
      userPromptRows: [
        rowAt(1, "first", 10),
        rowAt(3, "second", 20),
        rowAt(5, "third", 30),
      ],
    });

    expect(paired.map((prompt) => [prompt.promptId, prompt.ordinal])).toEqual([
      ["a", 1],
      ["c", 5],
    ]);
  });

  test("leaves a prompt without a transcript row unpaired and renumbers the rest", () => {
    const paired = pairPromptsToTranscript({
      prompts: [
        promptAt("a", "first", 10),
        promptAt("b", "second", 20),
        promptAt("c", "third", 30),
      ],
      userPromptRows: [rowAt(1, "first", 10), rowAt(5, "third", 30)],
    });

    expect(
      paired.map((prompt) => [prompt.promptId, prompt.promptNumber]),
    ).toEqual([
      ["a", 1],
      ["c", 2],
    ]);
  });

  test("carries the prompt's timing gaps through", () => {
    const paired = pairPromptsToTranscript({
      prompts: [
        {
          ...promptAt("a", "first", 10),
          msSincePreviousPrompt: 4_000,
          msSincePreviousTurnEnd: 2_000,
        },
      ],
      userPromptRows: [rowAt(1, "first", 10)],
    });

    expect(paired[0]).toMatchObject({
      msSincePreviousPrompt: 4_000,
      msSincePreviousTurnEnd: 2_000,
    });
  });

  test("returns nothing for empty input on either side", () => {
    expect(
      pairPromptsToTranscript({
        prompts: [],
        userPromptRows: [rowAt(1, "x", 1)],
      }),
    ).toEqual([]);
    expect(
      pairPromptsToTranscript({
        prompts: [promptAt("a", "x", 1)],
        userPromptRows: [],
      }),
    ).toEqual([]);
  });
});
