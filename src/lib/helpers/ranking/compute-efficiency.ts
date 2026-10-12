import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { CaptureMetricName } from "@/lib/enums/capture";
import type { CaptureMetricValues } from "@/lib/types/capture-query";
import type {
  EfficiencyFigures,
  EfficiencyInput,
  ToMinutesUsedInput,
} from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_MINUTE = 60_000;

const AGENT_LINE_METRICS = [
  CaptureMetricName.AgentLinesKept,
  CaptureMetricName.AgentLinesRewritten,
  CaptureMetricName.AgentLinesReverted,
  CaptureMetricName.AgentLinesUnknown,
] as const;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Minutes a started attempt used, capped at its limit, or null without a start or a limit. */
export function toMinutesUsed(input: ToMinutesUsedInput): number | null {
  const { startedAt, submittedAt, timeLimitMinutes } = input;
  if (
    startedAt === null ||
    timeLimitMinutes === null ||
    timeLimitMinutes <= 0
  ) {
    return null;
  }
  return Math.min(
    (submittedAt.getTime() - startedAt.getTime()) / MS_PER_MINUTE,
    timeLimitMinutes,
  );
}

/** Failed and interrupted turns over prompts, or null without a prompt to divide by. */
function toFailedTurnShare(metrics: CaptureMetricValues): number | null {
  const promptCount = metrics[CaptureMetricName.PromptCount];
  const failedTurnCount = metrics[CaptureMetricName.FailedTurnCount];
  const interruptCount = metrics[CaptureMetricName.InterruptCount];
  if (
    promptCount === undefined ||
    promptCount === null ||
    promptCount <= 0 ||
    failedTurnCount === undefined ||
    failedTurnCount === null ||
    interruptCount === undefined ||
    interruptCount === null
  ) {
    return null;
  }
  return (failedTurnCount + interruptCount) / promptCount;
}

/** Reverted agent lines over every agent line, or null without an agent line. */
function toWastedAgentShare(metrics: CaptureMetricValues): number | null {
  const reverted = metrics[CaptureMetricName.AgentLinesReverted];
  if (reverted === undefined || reverted === null) return null;
  const total = AGENT_LINE_METRICS.reduce(
    (sum, name) => sum + (metrics[name] ?? 0),
    0,
  );
  return total > 0 ? reverted / total : null;
}

// A time-expired attempt used the whole clock by definition, whatever its
// timestamps say. Spend only counts on company-paid keys; own keys aren't metered.
/** What an attempt cost to get its result: time, AI spend and wasted agent work. */
export function computeEfficiency(input: EfficiencyInput): EfficiencyFigures {
  const isTimed =
    input.format === AssessmentFormat.Timed &&
    input.timeLimitMinutes !== null &&
    input.timeLimitMinutes > 0;
  const isTimeExpired =
    input.collectionReason === AssessmentCollectionReason.TimeExpired;
  const minutesUsed = !isTimed
    ? null
    : isTimeExpired
      ? input.timeLimitMinutes
      : toMinutesUsed(input);
  const timeLimitMinutes = isTimed ? input.timeLimitMinutes : null;

  return {
    timeUsedShare:
      minutesUsed === null || timeLimitMinutes === null
        ? null
        : minutesUsed / timeLimitMinutes,
    minutesUsed,
    timeLimitMinutes,
    aiSpentUsd:
      input.aiKeyProviders.length > 0
        ? input.aiSpentNanoUsd / NANO_USD_PER_USD
        : null,
    failedTurnShare:
      input.metrics === null ? null : toFailedTurnShare(input.metrics),
    wastedAgentShare:
      input.metrics === null ? null : toWastedAgentShare(input.metrics),
  };
}
