import { describe, expect, test } from "vitest";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { CaptureMetricName } from "@/lib/enums/capture";
import {
  computeEfficiency,
  toMinutesUsed,
} from "@/lib/helpers/ranking/compute-efficiency";
import type { EfficiencyInput } from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-10-10T09:00:00Z");

const MS_PER_MINUTE = 60_000;

const TAKE_HOME: EfficiencyInput = {
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  startedAt: null,
  submittedAt: new Date("2026-10-11T09:00:00Z"),
  collectionReason: null,
  aiKeyProviders: [],
  aiSpentNanoUsd: 0,
  metrics: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildTimed(
  minutesUsed: number,
  overrides: Partial<EfficiencyInput> = {},
): EfficiencyInput {
  return {
    ...TAKE_HOME,
    format: AssessmentFormat.Timed,
    timeLimitMinutes: 90,
    startedAt: STARTED_AT,
    submittedAt: new Date(STARTED_AT.getTime() + minutesUsed * MS_PER_MINUTE),
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toMinutesUsed", () => {
  test("caps the minutes at the limit", () => {
    const submittedAt = new Date(STARTED_AT.getTime() + 120 * MS_PER_MINUTE);
    expect(
      toMinutesUsed({
        startedAt: STARTED_AT,
        submittedAt,
        timeLimitMinutes: 90,
      }),
    ).toBe(90);
  });

  test("is null without a start or a positive limit", () => {
    const submittedAt = new Date(STARTED_AT.getTime() + 10 * MS_PER_MINUTE);
    expect(
      toMinutesUsed({ startedAt: null, submittedAt, timeLimitMinutes: 90 }),
    ).toBeNull();
    expect(
      toMinutesUsed({
        startedAt: STARTED_AT,
        submittedAt,
        timeLimitMinutes: 0,
      }),
    ).toBeNull();
  });
});

describe("computeEfficiency", () => {
  test("a timed attempt reports its share of the limit", () => {
    const figures = computeEfficiency(buildTimed(45));
    expect(figures.timeUsedShare).toBe(0.5);
    expect(figures.minutesUsed).toBe(45);
    expect(figures.timeLimitMinutes).toBe(90);
  });

  test("a time-expired attempt used the whole clock", () => {
    const figures = computeEfficiency(
      buildTimed(30, {
        collectionReason: AssessmentCollectionReason.TimeExpired,
      }),
    );
    expect(figures.timeUsedShare).toBe(1);
    expect(figures.minutesUsed).toBe(90);
  });

  test("a take-home or an unstarted timed attempt has no time figure", () => {
    expect(computeEfficiency(TAKE_HOME).timeUsedShare).toBeNull();
    expect(computeEfficiency(TAKE_HOME).timeLimitMinutes).toBeNull();
    expect(
      computeEfficiency(buildTimed(45, { startedAt: null })).timeUsedShare,
    ).toBeNull();
  });

  test("spend counts only on company-paid keys", () => {
    expect(
      computeEfficiency({ ...TAKE_HOME, aiSpentNanoUsd: 2_500_000_000 })
        .aiSpentUsd,
    ).toBeNull();
    expect(
      computeEfficiency({
        ...TAKE_HOME,
        aiKeyProviders: [AiKeyProvider.Anthropic],
        aiSpentNanoUsd: 2_500_000_000,
      }).aiSpentUsd,
    ).toBe(2.5);
  });

  test("turn and agent-line shares come from the frozen metrics", () => {
    const figures = computeEfficiency({
      ...TAKE_HOME,
      metrics: {
        [CaptureMetricName.PromptCount]: 10,
        [CaptureMetricName.FailedTurnCount]: 2,
        [CaptureMetricName.InterruptCount]: 1,
        [CaptureMetricName.AgentLinesKept]: 60,
        [CaptureMetricName.AgentLinesRewritten]: 10,
        [CaptureMetricName.AgentLinesReverted]: 20,
        [CaptureMetricName.AgentLinesUnknown]: 10,
      },
    });
    expect(figures.failedTurnShare).toBe(0.3);
    expect(figures.wastedAgentShare).toBe(0.2);
  });

  test("no record, zero prompts or no agent lines leave the shares unknown", () => {
    expect(computeEfficiency(TAKE_HOME).failedTurnShare).toBeNull();
    expect(computeEfficiency(TAKE_HOME).wastedAgentShare).toBeNull();
    const figures = computeEfficiency({
      ...TAKE_HOME,
      metrics: {
        [CaptureMetricName.PromptCount]: 0,
        [CaptureMetricName.FailedTurnCount]: 0,
        [CaptureMetricName.InterruptCount]: 0,
        [CaptureMetricName.AgentLinesReverted]: 0,
      },
    });
    expect(figures.failedTurnShare).toBeNull();
    expect(figures.wastedAgentShare).toBeNull();
  });
});
