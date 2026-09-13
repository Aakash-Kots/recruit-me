import { describe, expect, test } from "vitest";
import {
  WORKBENCH_PROMPT_SCORE_PROMPT_MAX_CHARS,
  WORKBENCH_PROMPT_SCORE_TRANSCRIPT_MAX_CHARS,
} from "@/lib/constants/workbench";
import { AgentMessageRole } from "@/lib/enums/workbench";
import {
  renderSessionTranscript,
  renderSessionTranscriptWithinBudget,
} from "@/lib/helpers/workbench/render-session-transcript";
import type {
  PromptScoreTranscriptEntry,
  ScorableWorkbenchPrompt,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const prompts: ScorableWorkbenchPrompt[] = [
  {
    promptId: "ap_1",
    promptNumber: 1,
    ordinal: 1,
    text: "look at src/limit.ts",
    msSincePreviousPrompt: null,
    msSincePreviousTurnEnd: null,
  },
  {
    promptId: "ap_2",
    promptNumber: 2,
    ordinal: 4,
    text: "yes, do that",
    msSincePreviousPrompt: 42_400,
    msSincePreviousTurnEnd: 8_000,
  },
];

const transcript: PromptScoreTranscriptEntry[] = [
  { ordinal: 4, role: AgentMessageRole.User, text: "yes, do that" },
  { ordinal: 1, role: AgentMessageRole.User, text: "look at src/limit.ts" },
  {
    ordinal: 2,
    role: AgentMessageRole.Assistant,
    text: "I propose a token bucket.",
  },
  { ordinal: 3, role: AgentMessageRole.Tool, text: "[used tool Read]" },
  { ordinal: 5, role: AgentMessageRole.User, text: "unpaired follow-up" },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderSessionTranscript", () => {
  test("renders oldest-first with scorable prompts as numbered blocks", () => {
    const text = renderSessionTranscript({
      transcript,
      prompts,
      assistantMaxChars: 2_000,
    });

    expect(text).toBe(
      [
        '<prompt number="1" seconds_since_previous_prompt="none" seconds_since_agent_finished="none">',
        "look at src/limit.ts",
        "</prompt>",
        "assistant: I propose a token bucket.",
        "tool: [used tool Read]",
        '<prompt number="2" seconds_since_previous_prompt="42" seconds_since_agent_finished="8">',
        "yes, do that",
        "</prompt>",
        "user: unpaired follow-up",
      ].join("\n"),
    );
  });

  test("caps assistant text head and tail, never a prompt's context lines", () => {
    const text = renderSessionTranscript({
      transcript: [
        { ordinal: 2, role: AgentMessageRole.Assistant, text: "a".repeat(100) },
        { ordinal: 3, role: AgentMessageRole.Tool, text: "b".repeat(100) },
      ],
      prompts: [],
      assistantMaxChars: 20,
    });

    expect(text).toContain(
      `assistant: ${"a".repeat(10)}\n…[80 characters omitted]…\n${"a".repeat(10)}`,
    );
    expect(text).toContain(`tool: ${"b".repeat(100)}`);
  });

  test("truncates a pasted wall of a prompt but keeps its block", () => {
    const text = renderSessionTranscript({
      transcript: [{ ordinal: 1, role: AgentMessageRole.User, text: "x" }],
      prompts: [
        {
          ...prompts[0]!,
          text: "p".repeat(WORKBENCH_PROMPT_SCORE_PROMPT_MAX_CHARS + 10),
        },
      ],
      assistantMaxChars: 2_000,
    });

    expect(text).toContain("[10 characters omitted]");
    expect(text.startsWith('<prompt number="1"')).toBe(true);
    expect(text.endsWith("</prompt>")).toBe(true);
  });

  test("a zero cap keeps only the prompt blocks", () => {
    const text = renderSessionTranscript({
      transcript,
      prompts,
      assistantMaxChars: 0,
    });

    expect(text).not.toContain("assistant:");
    expect(text).not.toContain("tool:");
    expect(text).not.toContain("unpaired follow-up");
    expect(text).toContain('<prompt number="1"');
    expect(text).toContain('<prompt number="2"');
  });
});

describe("renderSessionTranscriptWithinBudget", () => {
  test("keeps the full render when it fits", () => {
    expect(renderSessionTranscriptWithinBudget({ transcript, prompts })).toBe(
      renderSessionTranscript({
        transcript,
        prompts,
        assistantMaxChars: 2_000,
      }),
    );
  });

  test("falls through the tiers until the render fits the budget", () => {
    const longAssistantRows = Array.from({ length: 150 }, (_, index) => ({
      ordinal: index + 2,
      role: AgentMessageRole.Assistant,
      text: "a".repeat(2_000),
    }));
    const text = renderSessionTranscriptWithinBudget({
      transcript: [transcript[1]!, ...longAssistantRows],
      prompts: [prompts[0]!],
    });

    expect(text.length).toBeLessThanOrEqual(
      WORKBENCH_PROMPT_SCORE_TRANSCRIPT_MAX_CHARS,
    );
    expect(text).toContain("[1600 characters omitted]");
    expect(text).toContain('<prompt number="1"');
  });

  test("returns the prompts-only tier even when that still exceeds the budget", () => {
    const manyPrompts = Array.from({ length: 60 }, (_, index) => ({
      ...prompts[0]!,
      promptId: `ap_${index}`,
      promptNumber: index + 1,
      ordinal: index + 1,
      text: "p".repeat(WORKBENCH_PROMPT_SCORE_PROMPT_MAX_CHARS),
    }));
    const text = renderSessionTranscriptWithinBudget({
      transcript: manyPrompts.map((prompt) => ({
        ordinal: prompt.ordinal,
        role: AgentMessageRole.User,
        text: prompt.text,
      })),
      prompts: manyPrompts,
    });

    expect(text.length).toBeGreaterThan(
      WORKBENCH_PROMPT_SCORE_TRANSCRIPT_MAX_CHARS,
    );
    expect(text).toContain('<prompt number="60"');
  });
});
