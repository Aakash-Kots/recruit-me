import { describe, expect, test } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { shouldIngestClaudeHookEvent } from "@/lib/helpers/harness/should-ingest-claude-hook-event";
import type { ClaudeHookEvent } from "@/lib/schemas";
import {
  postToolUseEditFixture,
  preToolUseEditFixture,
  subagentStartFixture,
} from "./claude-hook-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHILD_TOOL_EVENT: ClaudeHookEvent = {
  ...postToolUseEditFixture,
  agent_id: "a9465b0fec5bb2d25",
  agent_type: "Explore",
};

const INTERNAL_AGENT_TOOL_EVENT: ClaudeHookEvent = {
  ...postToolUseEditFixture,
  agent_id: "a1b2c3d4e5f6a7b8c",
  agent_type: "",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("shouldIngestClaudeHookEvent", () => {
  test("keeps a doc-02 event under the own-harness disclosure", () => {
    expect(
      shouldIngestClaudeHookEvent({
        event: postToolUseEditFixture,
        disclosureVersion: AssessmentDisclosureVersion.V4,
      }),
    ).toBe(true);
  });

  test("drops every event under a disclosure that predates hooks", () => {
    expect(
      shouldIngestClaudeHookEvent({
        event: postToolUseEditFixture,
        disclosureVersion: AssessmentDisclosureVersion.V2,
      }),
    ).toBe(false);
  });

  test("keeps an edit proposal only once the edit ledger is disclosed", () => {
    expect(
      shouldIngestClaudeHookEvent({
        event: preToolUseEditFixture,
        disclosureVersion: AssessmentDisclosureVersion.V5,
      }),
    ).toBe(false);
    expect(
      shouldIngestClaudeHookEvent({
        event: preToolUseEditFixture,
        disclosureVersion: AssessmentDisclosureVersion.V6,
      }),
    ).toBe(true);
  });

  test("drops a full-hook-set event the candidate was never told about", () => {
    expect(
      shouldIngestClaudeHookEvent({
        event: subagentStartFixture,
        disclosureVersion: AssessmentDisclosureVersion.V4,
      }),
    ).toBe(false);
    expect(
      shouldIngestClaudeHookEvent({
        event: subagentStartFixture,
        disclosureVersion: AssessmentDisclosureVersion.V5,
      }),
    ).toBe(true);
  });

  test("drops a sub-agent's tool use below V5 and keeps it at V5", () => {
    expect(
      shouldIngestClaudeHookEvent({
        event: CHILD_TOOL_EVENT,
        disclosureVersion: AssessmentDisclosureVersion.V4,
      }),
    ).toBe(false);
    expect(
      shouldIngestClaudeHookEvent({
        event: CHILD_TOOL_EVENT,
        disclosureVersion: AssessmentDisclosureVersion.V5,
      }),
    ).toBe(true);
  });

  test("drops Claude Code's own untyped agents even at V5", () => {
    expect(
      shouldIngestClaudeHookEvent({
        event: INTERNAL_AGENT_TOOL_EVENT,
        disclosureVersion: AssessmentDisclosureVersion.V5,
      }),
    ).toBe(false);
  });
});
