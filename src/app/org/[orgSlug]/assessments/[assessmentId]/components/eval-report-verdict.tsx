import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_LEVEL_LABELS,
  ASSESSMENT_EVAL_PROMPT_VERSIONS,
  EVAL_DISTRIBUTION_BUCKET_LABELS,
} from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import {
  type AssessmentEval,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import type {
  CompletedEvalRunView,
  LeadSentenceSplit,
} from "@/lib/types/assessment-evals";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportVerdictProps = {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
  verdict: LeadSentenceSplit;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A run is stale by its prompt or, failing that, by its Code profile; the
// sentence names whichever moved on.
/** Why a stale run's level may not match a fresh one. */
function describeStaleness(
  assessmentEval: AssessmentEval,
  run: CompletedEvalRunView,
): string {
  const currentPrompt = ASSESSMENT_EVAL_PROMPT_VERSIONS[assessmentEval];
  if (run.codeProfile === null || run.promptVersion !== currentPrompt) {
    return `Judged under prompt v${run.promptVersion}; this eval now runs v${currentPrompt}.`;
  }
  const { codeTaskType, profileVersion } = run.codeProfile;
  return `Graded with the ${CODE_TASK_TYPE_POLICIES[codeTaskType].label} profile v${profileVersion}; this eval now uses v${CODE_EVAL_PROFILES[codeTaskType].version}.`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The question the eval answers heads the block, so the level reads as an
// answer to it rather than as a bare score.
/** An eval report's opening: the eval's question, its level, and the summary's first sentence as the headline. */
export function EvalReportVerdict({
  eval: assessmentEval,
  run,
  verdict,
}: EvalReportVerdictProps) {
  return (
    <section
      id="verdict"
      aria-labelledby="verdict-heading"
      data-tour={TourTarget.EvalReportVerdict}
      className="flex scroll-mt-18 flex-col gap-4 rounded-xl border p-6"
    >
      <h2 id="verdict-heading" className="text-muted-foreground text-sm">
        {ASSESSMENT_EVAL_CATALOG[assessmentEval].question}
      </h2>
      {run.isInCalibration ? (
        <span className="text-muted-foreground text-sm font-medium">
          {
            EVAL_DISTRIBUTION_BUCKET_LABELS[
              EvalDistributionBucket.InCalibration
            ]
          }
        </span>
      ) : (
        <div className="flex items-center gap-3">
          <EvalLevelMeter level={run.level} />
          <span className="text-base font-semibold tabular-nums">
            {run.levelLabel}
            <span className="text-muted-foreground font-normal">
              {" "}
              · {run.level} of {ASSESSMENT_EVAL_LEVEL_LABELS.length}
            </span>
          </span>
        </div>
      )}
      <p className="text-xl leading-snug font-semibold text-pretty">
        {verdict.lead}
      </p>
      {verdict.rest === null ? null : (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {verdict.rest}
        </p>
      )}
      {run.isPromptStale ? (
        <p className="text-muted-foreground text-xs text-pretty">
          {describeStaleness(assessmentEval, run)}
        </p>
      ) : null}
    </section>
  );
}
