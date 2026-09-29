import {
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { RECORDING_TIMELINE_ATTEMPTS } from "@/lib/constants/recording-observations";
import { LlmCallStage } from "@/lib/enums/ai";
import { RecordingTimelineSource } from "@/lib/enums/recording-observations";
import { sumOpenRouterUsage } from "@/lib/helpers/ai/sum-openrouter-usage";
import { buildFallbackRecordingTimeline } from "@/lib/helpers/recording-observations/build-fallback-recording-timeline";
import { buildRecordingTimelineMessages } from "@/lib/helpers/recording-observations/build-recording-timeline-messages";
import { verifyRecordingTimeline } from "@/lib/helpers/recording-observations/verify-recording-timeline";
import { recordingTimelineSchema } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type {
  RecordingTimelineResult,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";
import { createStructuredCompletion } from "@/server/ai/structured-completion";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RollUpRecordingTimelineInput = {
  /** Observed windows only. */
  observations: readonly StoredWindowObservation[];
  /** From the recording's coverage stamp. */
  gaps: readonly StampedRecordingGap[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Never throws: a call that fails or a timeline that never verifies falls back to
// one grouped in code, so the eval never fails because this step did.
/** Merge every observed window's steps into one recruiter-facing phase timeline. */
export async function rollUpRecordingTimeline({
  observations,
  gaps,
}: RollUpRecordingTimelineInput): Promise<RecordingTimelineResult> {
  let usages: OpenRouterUsage[] = [];
  let failures: string[] = [];

  for (let attempt = 1; attempt <= RECORDING_TIMELINE_ATTEMPTS; attempt += 1) {
    const { messages, shownSteps } = buildRecordingTimelineMessages({
      observations,
      gaps,
      failures,
    });
    if (shownSteps.length === 0) break;

    try {
      const completion = await createStructuredCompletion({
        model: MODEL_ASSESSMENT_EVAL,
        schema: recordingTimelineSchema,
        schemaName: "recording_timeline",
        stage: LlmCallStage.RecordingObservation,
        reasoningEffort: ASSESSMENT_EVAL_REASONING_EFFORT,
        timeoutMs: ASSESSMENT_EVAL_TIMEOUT_MS,
        messages,
      });
      usages = [...usages, completion.usage];

      failures = verifyRecordingTimeline({
        timeline: completion.data,
        shownSteps,
        gaps,
      });
      if (failures.length === 0) {
        return {
          timeline: { ...completion.data, source: RecordingTimelineSource.Model },
          usage: sumOpenRouterUsage(usages),
          modelId: completion.servingModel,
          providerSlug: completion.servingProvider,
        };
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "the model call failed";
      console.error(`[roll-up-recording-timeline] timeline call failed, falling back: ${reason}`);
      break;
    }
  }

  if (failures.length > 0) {
    console.error(
      `[roll-up-recording-timeline] timeline never verified, falling back: ${failures.join(" ")}`,
    );
  }
  return {
    timeline: buildFallbackRecordingTimeline({ observations, gaps }),
    usage: sumOpenRouterUsage(usages),
    modelId: null,
    providerSlug: null,
  };
}
