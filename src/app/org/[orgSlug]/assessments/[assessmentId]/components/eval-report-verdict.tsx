import { InfoTooltip } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/info-tooltip";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_LEVEL_LABELS,
  ASSESSMENT_EVAL_PROMPT_VERSIONS,
  ASSESSMENT_EVAL_UPSTREAMS,
  EVAL_DISTRIBUTION_BUCKET_LABELS,
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_NARRATIVE_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import {
  type AssessmentEval,
  EvalDistributionBucket,
} from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import { StatusTone } from "@/lib/enums/status";
import type {
  CompletedEvalRunView,
  LeadSentenceSplit,
} from "@/lib/types/assessment-evals";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";
import { StatusLabel } from "@/shared-components/status-label";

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

// Checked in order: the prompt, Steering's narrative and recording-check prompts,
// the Code profile, then an upstream re-run; the sentence names the first.
/** Why a stale run's result may not match a fresh one. */
function describeStaleness(
  assessmentEval: AssessmentEval,
  run: CompletedEvalRunView,
): string {
  const currentPrompt = ASSESSMENT_EVAL_PROMPT_VERSIONS[assessmentEval];
  if (run.promptVersion !== null && run.promptVersion < currentPrompt) {
    return `Judged under prompt v${run.promptVersion}; this eval now runs v${currentPrompt}.`;
  }
  if (
    run.narrativePromptVersion !== null &&
    run.narrativePromptVersion < STEERING_NARRATIVE_PROMPT_VERSION
  ) {
    return `Written up under narrative v${run.narrativePromptVersion}; this eval now runs v${STEERING_NARRATIVE_PROMPT_VERSION}.`;
  }
  if (
    run.recordingPromptVersion !== null &&
    run.recordingPromptVersion < INCIDENT_RECORDING_PROMPT_VERSION
  ) {
    return `Recording checked under v${run.recordingPromptVersion}; this eval now runs v${INCIDENT_RECORDING_PROMPT_VERSION}.`;
  }
  if (run.isPromptStale && run.codeProfile !== null) {
    const { codeTaskType, profileVersion } = run.codeProfile;
    return `Graded with the ${CODE_TASK_TYPE_POLICIES[codeTaskType].label} profile v${profileVersion}; this eval now uses v${CODE_EVAL_PROFILES[codeTaskType].version}.`;
  }
  const upstreams = ASSESSMENT_EVAL_UPSTREAMS[assessmentEval]
    .map((upstream) => ASSESSMENT_EVAL_CATALOG[upstream].label)
    .join(" or ");
  return `${upstreams} was re-run after this ran.`;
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
  const { label } = ASSESSMENT_EVAL_CATALOG[assessmentEval];
  const { coverage } = run;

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
        <span className="text-muted-foreground flex items-center gap-1.5 text-sm font-medium">
          {
            EVAL_DISTRIBUTION_BUCKET_LABELS[
              EvalDistributionBucket.InCalibration
            ]
          }
          <InfoTooltip subject="calibration">
            {label} is being checked against hand-labelled sessions. Its levels
            aren&apos;t shown yet.
          </InfoTooltip>
          {coverage?.isPartialEvidence ? (
            <StatusLabel tone={StatusTone.Gray} label="Partial evidence" />
          ) : null}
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
      {coverage?.isTakeHome ? (
        <p className="text-muted-foreground text-sm text-pretty">
          Take-home: no recording, so oversight can&apos;t be judged.
        </p>
      ) : null}
      {run.isPromptStale || run.isUpstreamChanged ? (
        <p className="text-muted-foreground text-xs text-pretty">
          {describeStaleness(assessmentEval, run)}
        </p>
      ) : null}
    </section>
  );
}
