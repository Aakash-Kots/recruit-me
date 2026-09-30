import { describe, expect, test } from "bun:test";
import { CODE_REVIEW_EVENT_TARGET_MAX_CHARS } from "@/lib/constants/code-review";
import { EvalRunEventKind } from "@/lib/enums/assessment-evals";
import { CodeReviewToolCallStatus, CodeReviewToolKind } from "@/lib/enums/code-review";
import { toProgressEvents } from "../to-progress-events.ts";
import {
  assistantFixture,
  retryPart,
  stepFinishPart,
  stepStartPart,
  textPart,
  toolPart,
} from "./session-fixtures.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REPO = "/review/0/repo";
const MAX_STEPS = 40;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toProgressEvents", () => {
  test("reports a tool call once it ends, and only once", () => {
    const running = toolPart({ tool: "read", status: "running", input: { filePath: "src/app.ts" }, id: "tool-1" });
    const first = toProgressEvents({
      messages: [assistantFixture({ parts: [running] })],
      emittedPartIds: new Set(),
      repo: REPO,
      maxSteps: MAX_STEPS,
    });
    expect(first.payloads).toEqual([]);

    const completed = toolPart({ tool: "read", status: "completed", input: { filePath: "src/app.ts" }, id: "tool-1" });
    const messages = [assistantFixture({ parts: [completed] })];
    const second = toProgressEvents({ messages, emittedPartIds: first.emittedPartIds, repo: REPO, maxSteps: MAX_STEPS });
    expect(second.payloads).toEqual([
      {
        kind: EvalRunEventKind.ToolCall,
        tool: CodeReviewToolKind.Read,
        target: "src/app.ts",
        status: CodeReviewToolCallStatus.Completed,
        durationMs: 250,
      },
    ]);

    const third = toProgressEvents({ messages, emittedPartIds: second.emittedPartIds, repo: REPO, maxSteps: MAX_STEPS });
    expect(third.payloads).toEqual([]);
  });

  test("numbers model steps across the turn's messages", () => {
    const messages = [
      assistantFixture({ parts: [stepStartPart(), stepFinishPart(1200.4, 80)] }),
      assistantFixture({ parts: [stepStartPart(), stepFinishPart(1500, 90.6)] }),
    ];
    const { payloads } = toProgressEvents({ messages, emittedPartIds: new Set(), repo: REPO, maxSteps: MAX_STEPS });
    expect(payloads).toEqual([
      { kind: EvalRunEventKind.ModelStep, step: 1, maxSteps: MAX_STEPS, inputTokens: 1200, outputTokens: 80 },
      { kind: EvalRunEventKind.ModelStep, step: 2, maxSteps: MAX_STEPS, inputTokens: 1500, outputTokens: 91 },
    ]);
  });

  test("never carries model text, tool output or search patterns", () => {
    const messages = [
      assistantFixture({
        parts: [
          textPart("the candidate's secret plan"),
          toolPart({ tool: "grep", status: "completed", input: { pattern: "API_KEY=" } }),
          toolPart({ tool: "glob", status: "error", input: { pattern: "**/*.env" } }),
          toolPart({ tool: "bash", status: "completed", input: { command: "cat .env" } }),
          retryPart(2),
        ],
      }),
    ];
    const { payloads } = toProgressEvents({ messages, emittedPartIds: new Set(), repo: REPO, maxSteps: MAX_STEPS });
    expect(payloads).toEqual([
      {
        kind: EvalRunEventKind.ToolCall,
        tool: CodeReviewToolKind.Search,
        target: null,
        status: CodeReviewToolCallStatus.Completed,
        durationMs: 250,
      },
      {
        kind: EvalRunEventKind.ToolCall,
        tool: CodeReviewToolKind.Search,
        target: null,
        status: CodeReviewToolCallStatus.Failed,
        durationMs: 250,
      },
      {
        kind: EvalRunEventKind.ToolCall,
        tool: CodeReviewToolKind.Other,
        target: null,
        status: CodeReviewToolCallStatus.Completed,
        durationMs: 250,
      },
      { kind: EvalRunEventKind.ModelRetry, attempt: 2 },
    ]);
    const wire = JSON.stringify(payloads);
    ["secret plan", "API_KEY", "*.env", "cat .env", "secret file contents"].forEach((leak) =>
      expect(wire).not.toContain(leak),
    );
  });

  test("drops the target of a read outside the repo", () => {
    const messages = [
      assistantFixture({ parts: [toolPart({ tool: "read", status: "completed", input: { filePath: "/etc/passwd" } })] }),
    ];
    const { payloads } = toProgressEvents({ messages, emittedPartIds: new Set(), repo: REPO, maxSteps: MAX_STEPS });
    expect(payloads).toMatchObject([{ kind: EvalRunEventKind.ToolCall, target: null }]);
  });

  test("keeps the tail of a path too long to send whole", () => {
    const filePath = `${"deep/".repeat(200)}users.ts`;
    const messages = [assistantFixture({ parts: [toolPart({ tool: "read", status: "completed", input: { filePath } })] })];
    const { payloads } = toProgressEvents({ messages, emittedPartIds: new Set(), repo: REPO, maxSteps: MAX_STEPS });
    const [payload] = payloads;
    const target = payload?.kind === EvalRunEventKind.ToolCall ? payload.target : null;
    expect(target?.length).toBe(CODE_REVIEW_EVENT_TARGET_MAX_CHARS);
    expect(target?.startsWith("…")).toBe(true);
    expect(target?.endsWith("/users.ts")).toBe(true);
  });
});
