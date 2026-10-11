import { RerunEvalButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  ASSESSMENT_EVAL_RUN_STATUS_LABELS,
} from "@/lib/constants/assessment-evals";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  isEvalRerunOffered,
  toEvalRerunLabel,
} from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import type {
  CompletedEvalRunView,
  EvalRunAttemptSummary,
} from "@/lib/types/assessment-evals";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportAboutProps = {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
  /** The upstream a re-run would wait for, null when none is in flight. */
  awaitingUpstream: AssessmentEval | null;
  displayTimeZone: string;
  isManager: boolean;
};

/** One labelled fact about how a run was made. */
type RunFact = {
  label: string;
  value: string;
};

type EarlierRunsProps = {
  attempts: EvalRunAttemptSummary[];
  displayTimeZone: string;
};

type RunFactListProps = {
  facts: RunFact[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One attempt's line: its outcome, prompt, model and finish time, skipping what it never had. */
function describeAttempt(
  attempt: EvalRunAttemptSummary,
  displayTimeZone: string,
): string {
  const outcome =
    (attempt.level === null
      ? undefined
      : ASSESSMENT_EVAL_LEVEL_LABELS[attempt.level - 1]) ??
    ASSESSMENT_EVAL_RUN_STATUS_LABELS[attempt.status];
  return [
    `Attempt ${attempt.attempt}`,
    outcome,
    attempt.promptVersion === null ? null : `prompt v${attempt.promptVersion}`,
    attempt.modelId,
    attempt.completedAt === null
      ? null
      : formatDateTime({
          value: attempt.completedAt,
          timeZone: displayTimeZone,
        }),
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RunFactList({ facts }: RunFactListProps) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
      {facts.map((fact) => (
        <div key={fact.label} className="contents">
          <dt className="text-muted-foreground">{fact.label}</dt>
          <dd className="font-mono text-xs leading-5 break-all">
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The results re-runs replaced, newest first, or nothing for a first attempt. */
function EarlierRuns({ attempts, displayTimeZone }: EarlierRunsProps) {
  if (attempts.length === 0) return null;
  return (
    <div className="mt-4 space-y-1.5 text-sm">
      <p className="text-muted-foreground">Earlier runs</p>
      <ul className="space-y-1">
        {attempts.map((attempt) => (
          <li
            key={attempt.attempt}
            className="font-mono text-xs leading-5 break-all"
          >
            {describeAttempt(attempt, displayTimeZone)}
          </li>
        ))}
      </ul>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Folded and last: how the run was made matters when auditing a level, not when
// reading one. A Code run's task type is the profile it was graded with, which
// runs from before profiles lack and were graded as General.
/** How an eval run was made: its profile, model, prompt, attempt, finish time and earlier attempts, with a manager's re-run. */
export function EvalReportAbout({
  eval: assessmentEval,
  run,
  awaitingUpstream,
  displayTimeZone,
  isManager,
}: EvalReportAboutProps) {
  const facts: RunFact[] = [
    assessmentEval !== AssessmentEval.Code
      ? null
      : {
          label: "Task type",
          value:
            run.codeProfile === null
              ? "General (before profiles)"
              : `${CODE_TASK_TYPE_POLICIES[run.codeProfile.codeTaskType].label} · profile v${run.codeProfile.profileVersion}`,
        },
    run.modelId === null ? null : { label: "Model", value: run.modelId },
    run.promptVersion === null
      ? null
      : { label: "Prompt", value: `v${run.promptVersion}` },
    run.narrativePromptVersion === null
      ? null
      : { label: "Narrative", value: `v${run.narrativePromptVersion}` },
    run.recordingPromptVersion === null
      ? null
      : { label: "Recording check", value: `v${run.recordingPromptVersion}` },
    { label: "Attempt", value: String(run.attempt) },
    run.completedAt === null
      ? null
      : {
          label: "Finished",
          value: formatDateTime({
            value: run.completedAt,
            timeZone: displayTimeZone,
          }),
        },
  ].filter((fact) => fact !== null);

  return (
    <section
      id="about"
      aria-label="About this run"
      className="scroll-mt-18 border-t pt-6"
    >
      <SectionDisclosure label="About this run">
        <RunFactList facts={facts} />
        <EarlierRuns
          attempts={run.earlierAttempts}
          displayTimeZone={displayTimeZone}
        />
        {isManager && isEvalRerunOffered(run) ? (
          <RerunEvalButton
            eval={assessmentEval}
            label={toEvalRerunLabel({
              eval: assessmentEval,
              run,
              awaitingUpstream,
            })}
          />
        ) : null}
      </SectionDisclosure>
    </section>
  );
}
