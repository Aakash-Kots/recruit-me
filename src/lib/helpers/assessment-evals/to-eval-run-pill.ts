import { AssessmentEval, AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { StatusTone } from "@/lib/enums/status";
import type { ToEvalRunPillInput } from "@/lib/types/assessment-evals";
import type { AssessmentSectionPill } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// These evals spend most of a run waiting on or reading the recording and telemetry, not judging.
const RUNNING_LABELS: Partial<Record<AssessmentEval, string>> = {
  [AssessmentEval.AiCollaboration]: "Waiting for late activity",
  [AssessmentEval.ObservedWorkflow]: "Watching the recording",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Red, amber and green mean run state here, never level, so a completed run
// carries no pill unless its prompt is stale.
/** The pill an eval tile, sheet or cohort cell shows for a run's state, or null for a current result. */
export function toEvalRunPill({
  eval: assessmentEval,
  run,
}: ToEvalRunPillInput): AssessmentSectionPill | null {
  if (run === null) return { tone: StatusTone.Gray, label: "Not run" };
  switch (run.status) {
    case AssessmentEvalRunStatus.Pending:
      return { tone: StatusTone.Gray, label: "Queued" };
    case AssessmentEvalRunStatus.Running:
      return { tone: StatusTone.Gray, label: RUNNING_LABELS[assessmentEval] ?? "Running" };
    case AssessmentEvalRunStatus.Completed:
      return run.isPromptStale ? { tone: StatusTone.Amber, label: "Older prompt" } : null;
    case AssessmentEvalRunStatus.CitationFailed:
      return { tone: StatusTone.Amber, label: "Citations incomplete" };
    case AssessmentEvalRunStatus.Failed:
      return { tone: StatusTone.Red, label: "Failed" };
    case AssessmentEvalRunStatus.Skipped:
      return { tone: StatusTone.Gray, label: "Skipped" };
    case AssessmentEvalRunStatus.NotAssessable:
      return { tone: StatusTone.Gray, label: "Not assessable" };
  }
}
