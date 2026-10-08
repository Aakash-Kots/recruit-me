import { describe, expect, test } from "bun:test";
import type { PermissionRuleConfig } from "@opencode-ai/sdk/v2";
import { CODE_REVIEW_OPENCODE_AGENT } from "@/lib/constants/code-review";
import { buildSlotConfig } from "../build-slot-config.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const MODEL = "claude-sonnet-5-5";

const config = buildSlotConfig({
  systemFile: "/review/0/out/system.md",
  maxSteps: 60,
  model: MODEL,
});
const reviewer = config.agent?.[CODE_REVIEW_OPENCODE_AGENT];

function permissionOf(key: string): PermissionRuleConfig | undefined {
  const permission = reviewer?.permission;
  return typeof permission === "object" ? permission[key] : undefined;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildSlotConfig", () => {
  test("never asks, since nobody is there to answer", () => {
    expect(JSON.stringify(config)).not.toContain('"ask"');
  });

  test("denies everything first, so later rules win", () => {
    const permission = reviewer?.permission;
    expect(
      typeof permission === "object" && Object.entries(permission)[0],
    ).toEqual(["*", "deny"]);
  });

  test("allows reads and denies edits, the web and paths outside the repo", () => {
    expect(permissionOf("read")).toBe("allow");
    expect(permissionOf("edit")).toBe("deny");
    expect(permissionOf("webfetch")).toBe("deny");
    expect(permissionOf("websearch")).toBe("deny");
    expect(permissionOf("external_directory")).toBe("deny");
    expect(permissionOf("task")).toBe("deny");
  });

  test("denies the shell outright", () => {
    expect(permissionOf("bash")).toBe("deny");
  });

  test("takes secrets from env references and the prompt from its file", () => {
    const provider = Object.values(config.provider ?? {})[0];
    expect(provider?.options?.apiKey).toBe("{env:REVIEW_RUN_TOKEN}");
    expect(provider?.options?.baseURL).toBe("{env:REVIEW_PROXY_URL}");
    expect(reviewer?.prompt).toBe("{file:/review/0/out/system.md}");
  });

  test("serves the job's model through the proxy provider", () => {
    const [providerId, provider] =
      Object.entries(config.provider ?? {})[0] ?? [];
    expect(config.model).toBe(`${providerId}/${MODEL}`);
    expect(Object.keys(provider?.models ?? {})).toEqual([MODEL]);
  });

  test("speaks the Anthropic API, with no temperature for the model to reject", () => {
    const provider = Object.values(config.provider ?? {})[0];
    expect(provider?.npm).toBe("@ai-sdk/anthropic");
    expect(provider?.models?.[MODEL]?.temperature).toBe(false);
    expect(reviewer?.temperature).toBeUndefined();
  });

  test("never prunes history, so the prompt cache stays warm", () => {
    expect(config.compaction?.prune).toBe(false);
  });

  test("disables the built-in agents and project instructions", () => {
    for (const name of ["build", "plan", "general", "explore"]) {
      expect(config.agent?.[name]?.disable).toBe(true);
    }
    expect(config.default_agent).toBe(CODE_REVIEW_OPENCODE_AGENT);
    expect(config.instructions).toEqual([]);
    expect(config.share).toBe("disabled");
  });
});
