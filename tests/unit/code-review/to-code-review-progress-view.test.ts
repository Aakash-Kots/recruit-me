import { describe, expect, test } from "vitest";
import { EVAL_RUN_PROGRESS_ACTIVITY_MAX } from "@/lib/constants/code-review";
import {
  AssessmentEvalRunStatus,
  CodeQualityDimension,
  EvalRunEventKind,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewProgressPhase,
  CodeReviewSlotOutcome,
  CodeReviewToolCallStatus,
  CodeReviewToolKind,
  CodeReviewTurnKind,
} from "@/lib/enums/code-review";
import { toCodeReviewProgressView } from "@/lib/helpers/code-review/to-code-review-progress-view";
import type { EvalRunEventPayload } from "@/lib/schemas";
import type {
  EvalRunProgressSnapshot,
  StoredEvalRunEvent,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-09-30T10:00:00.000Z");

const ACCEPTED: EvalRunEventPayload = {
  kind: EvalRunEventKind.AnswerAccepted,
  level: 4,
  summary: "Clear module boundaries; thin error handling.",
  dimensions: [
    { key: CodeQualityDimension.Readability, level: 4 },
    { key: CodeQualityDimension.ErrorHandling, level: 2 },
  ],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toStoredEvents(
  payloads: readonly EvalRunEventPayload[],
): StoredEvalRunEvent[] {
  return payloads.map((payload, index) => ({
    id: `event_${index}`,
    payload,
    occurredAt: new Date(STARTED_AT.getTime() + index * 1_000),
  }));
}

function runningSnapshot(
  payloads: readonly EvalRunEventPayload[],
): EvalRunProgressSnapshot {
  return {
    status: AssessmentEvalRunStatus.Running,
    attempt: 1,
    costNanoUsd: 140_000_000,
    startedAt: STARTED_AT,
    events: toStoredEvents(payloads),
  };
}

function readOf(target: string | null): EvalRunEventPayload {
  return {
    kind: EvalRunEventKind.ToolCall,
    tool: CodeReviewToolKind.Read,
    target,
    status: CodeReviewToolCallStatus.Completed,
    durationMs: 12,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCodeReviewProgressView", () => {
  test("a pending run is queued, whatever an earlier attempt left behind", () => {
    const view = toCodeReviewProgressView({
      ...runningSnapshot([readOf("src/app.ts")]),
      status: AssessmentEvalRunStatus.Pending,
      startedAt: null,
    });

    expect(view).toMatchObject({
      phase: CodeReviewProgressPhase.Queued,
      startedAt: null,
      activity: [],
      preview: null,
    });
  });

  test("walks the phases from capacity wait to finishing", () => {
    const waiting = [
      { kind: EvalRunEventKind.Claimed },
      { kind: EvalRunEventKind.CapacityWaiting, round: 3, maxRounds: 30 },
    ] satisfies EvalRunEventPayload[];
    expect(toCodeReviewProgressView(runningSnapshot(waiting))).toMatchObject({
      phase: CodeReviewProgressPhase.WaitingForCapacity,
      capacityRound: 3,
      maxRounds: 30,
    });

    const starting = [
      ...waiting,
      { kind: EvalRunEventKind.SandboxStarted },
    ] satisfies EvalRunEventPayload[];
    expect(toCodeReviewProgressView(runningSnapshot(starting)).phase).toBe(
      CodeReviewProgressPhase.Starting,
    );

    const reviewing = [
      ...starting,
      { kind: EvalRunEventKind.TurnStarted, turn: CodeReviewTurnKind.Answer },
      readOf("src/app.ts"),
      {
        kind: EvalRunEventKind.ModelStep,
        step: 3,
        maxSteps: 40,
        inputTokens: 900,
        outputTokens: 40,
      },
    ] satisfies EvalRunEventPayload[];
    expect(toCodeReviewProgressView(runningSnapshot(reviewing))).toMatchObject({
      phase: CodeReviewProgressPhase.Reviewing,
      step: 3,
      maxSteps: 40,
      currentFile: "src/app.ts",
      filesOpened: 1,
      startedAt: STARTED_AT.toISOString(),
      costNanoUsd: 140_000_000,
    });

    const finishing = [
      ...reviewing,
      {
        kind: EvalRunEventKind.AnswerChecked,
        attempt: 1,
        isAccepted: true,
        rejectedCount: 0,
      },
    ] satisfies EvalRunEventPayload[];
    expect(toCodeReviewProgressView(runningSnapshot(finishing)).phase).toBe(
      CodeReviewProgressPhase.Finishing,
    );
  });

  test("never moves the phase backwards for an event that landed late", () => {
    const view = toCodeReviewProgressView(
      runningSnapshot([
        { kind: EvalRunEventKind.SandboxStarted },
        readOf("src/app.ts"),
        { kind: EvalRunEventKind.CapacityWaiting, round: 2, maxRounds: 30 },
      ]),
    );

    expect(view.phase).toBe(CodeReviewProgressPhase.Reviewing);
  });

  test("a rejected answer keeps the review going and names what was rejected", () => {
    const view = toCodeReviewProgressView(
      runningSnapshot([
        readOf("src/app.ts"),
        {
          kind: EvalRunEventKind.AnswerChecked,
          attempt: 1,
          isAccepted: false,
          rejectedCount: 2,
        },
        { kind: EvalRunEventKind.TurnStarted, turn: CodeReviewTurnKind.Retry },
      ]),
    );

    expect(view.phase).toBe(CodeReviewProgressPhase.Reviewing);
    expect(view.step).toBe(0);
    expect(view.activity.map((line) => line.label)).toEqual([
      "Read src/app.ts",
      "Answer failed the citation check (2 citations rejected)",
      "Asked the reviewer to fix its answer",
    ]);
  });

  test("the preview comes only from an accepted answer", () => {
    const before = toCodeReviewProgressView(
      runningSnapshot([
        {
          kind: EvalRunEventKind.AnswerChecked,
          attempt: 1,
          isAccepted: true,
          rejectedCount: 0,
        },
      ]),
    );
    expect(before.preview).toBeNull();

    const after = toCodeReviewProgressView(runningSnapshot([ACCEPTED]));
    expect(after.preview).toEqual({
      level: 4,
      summary: "Clear module boundaries; thin error handling.",
      dimensions: [
        { key: CodeQualityDimension.Readability, level: 4 },
        { key: CodeQualityDimension.ErrorHandling, level: 2 },
      ],
    });
  });

  test("lists only the latest activity, counting each opened file once", () => {
    const reads = Array.from({ length: 12 }, (_, index) =>
      readOf(`src/file-${index % 5}.ts`),
    );
    const view = toCodeReviewProgressView(
      runningSnapshot([
        ...reads,
        {
          kind: EvalRunEventKind.Finished,
          outcome: CodeReviewSlotOutcome.Completed,
        },
      ]),
    );

    expect(view.filesOpened).toBe(5);
    expect(view.activity).toHaveLength(EVAL_RUN_PROGRESS_ACTIVITY_MAX);
    expect(view.activity.at(-1)?.label).toBe(
      "Reviewer finished; verifying and storing the result",
    );
  });

  test("activity says nothing of tokens, and searches never say what they searched for", () => {
    const view = toCodeReviewProgressView(
      runningSnapshot([
        {
          kind: EvalRunEventKind.ModelStep,
          step: 1,
          maxSteps: 40,
          inputTokens: 98_765,
          outputTokens: 4_321,
        },
        {
          kind: EvalRunEventKind.ToolCall,
          tool: CodeReviewToolKind.Search,
          target: null,
          status: CodeReviewToolCallStatus.Completed,
          durationMs: 30,
        },
        readOf(null),
      ]),
    );

    expect(view.activity.map((line) => line.label)).toEqual([
      "Searched the repository",
      "Tried to read outside the repository",
    ]);
    expect(JSON.stringify(view)).not.toMatch(/98765|4321/);
  });
});
