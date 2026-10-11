import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { AssessmentEvalView } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors the reset a re-run writes, so the optimistic view matches the refreshed one.
/** An eval as it reads the moment a re-run is requested: the next attempt, queued. */
export function toQueuedEvalView(view: AssessmentEvalView): AssessmentEvalView {
  const { run } = view;
  if (run === null) return view;
  return {
    ...view,
    run: {
      status: AssessmentEvalRunStatus.Pending,
      runId: run.runId,
      attempt: run.attempt + 1,
      modelId: null,
      providerSlug: null,
      promptVersion: null,
      codeProfile: null,
      startedAt: null,
      completedAt: null,
      baseSha: null,
      wasTruncated: false,
      unreviewedPaths: [],
      earlierAttempts: run.earlierAttempts,
      isUpstreamChanged: false,
      narrativePromptVersion: null,
      recordingPromptVersion: null,
      sessionRecordId: null,
      upstreamAttempts: null,
    },
  };
}
