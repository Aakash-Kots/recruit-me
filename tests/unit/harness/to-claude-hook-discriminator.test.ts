import { describe, expect, test } from "vitest";
import { toClaudeHookDiscriminator } from "@/lib/helpers/harness/to-claude-hook-discriminator";
import {
  instructionsLoadedFixture,
  permissionRequestFixture,
  postToolBatchFixture,
  postToolUseEditFixture,
  preToolUseEditFixture,
  sessionEndFixture,
  sessionStartStartupFixture,
  stopFixture,
  subagentStopFixture,
  taskCreatedFixture,
  userPromptSubmitFixture,
} from "./claude-hook-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toClaudeHookDiscriminator", () => {
  test("a SessionStart keys on its source and transcript path", () => {
    expect(toClaudeHookDiscriminator(sessionStartStartupFixture)).toBe(
      "startup|/home/candidate/.claude/projects/-home-candidate-assessment-clone/6f1e9c74-2a3b-4c8d-9e10-abcdef012345.jsonl",
    );
  });

  test("a prompt and its Stop key on the prompt id", () => {
    expect(toClaudeHookDiscriminator(userPromptSubmitFixture)).toBe(
      "prompt_01H8XABCDEF",
    );
    expect(toClaudeHookDiscriminator(stopFixture)).toBe("prompt_01H8XABCDEF");
  });

  test("a tool hook keys on its tool use id, PreToolUse included", () => {
    expect(toClaudeHookDiscriminator(postToolUseEditFixture)).toBe(
      "toolu_01EDIT",
    );
    expect(toClaudeHookDiscriminator(preToolUseEditFixture)).toBe(
      "toolu_019uygypTx9RufUcTUg2RD75",
    );
  });

  test("a tool batch keys on its first call", () => {
    expect(toClaudeHookDiscriminator(postToolBatchFixture)).toBe(
      "toolu_01BATCHA",
    );
  });

  test("a SubagentStop keys on the plain agent id", () => {
    expect(toClaudeHookDiscriminator(subagentStopFixture)).toBe(
      "a9465b0fec5bb2d25",
    );
  });

  test("an InstructionsLoaded keys on its reason and file", () => {
    expect(toClaudeHookDiscriminator(instructionsLoadedFixture)).toBe(
      "session_start|/home/candidate/assessment-clone/CLAUDE.md",
    );
  });

  test("a task hook keys on its task id", () => {
    expect(toClaudeHookDiscriminator(taskCreatedFixture)).toBe("1");
  });

  test("a hook with nothing stable to key on has no discriminator", () => {
    expect(toClaudeHookDiscriminator(sessionEndFixture)).toBeNull();
    expect(toClaudeHookDiscriminator(permissionRequestFixture)).toBeNull();
  });
});
