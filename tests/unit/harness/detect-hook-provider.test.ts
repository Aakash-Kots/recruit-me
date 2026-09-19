import { describe, expect, test } from "vitest";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { detectHookProvider } from "@/lib/helpers/harness/detect-hook-provider";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("detectHookProvider", () => {
  test("a missing User-Agent resolves to Claude Code", () => {
    expect(detectHookProvider(undefined)).toBe(AgentProviderKind.ClaudeCode);
  });

  test("an empty User-Agent resolves to Claude Code", () => {
    expect(detectHookProvider("")).toBe(AgentProviderKind.ClaudeCode);
  });

  test("a User-Agent carrying a Copilot marker resolves to Copilot", () => {
    expect(detectHookProvider("GitHub-Copilot/1.2.3")).toBe(
      AgentProviderKind.Copilot,
    );
  });

  test("the Copilot marker is matched case-insensitively", () => {
    expect(detectHookProvider("VSCODE-COPILOT")).toBe(
      AgentProviderKind.Copilot,
    );
  });

  test("a Claude Code User-Agent resolves to Claude Code", () => {
    expect(detectHookProvider("claude-cli/2.0.0")).toBe(
      AgentProviderKind.ClaudeCode,
    );
  });

  test("an unrelated User-Agent resolves to Claude Code", () => {
    expect(detectHookProvider("curl/8.4.0")).toBe(AgentProviderKind.ClaudeCode);
  });
});
