import { RerunEvalButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { CodeTaskType } from "@/lib/enums/assessments";
import { isEvalRerunOffered } from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import type { CompletedEvalRunView } from "@/lib/types/assessment-evals";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportAboutProps = {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
  displayTimeZone: string;
  /** The attempt's pinned task type; null on an attempt issued before task types. */
  codeTaskType: CodeTaskType | null;
  isManager: boolean;
};

/** One labelled fact about how a run was made. */
type RunFact = {
  label: string;
  value: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Folded and last: how the run was made matters when auditing a level, not when
// reading one.
/** How an eval run was made: its task type, model, prompt, attempt and finish time, with a manager's re-run. */
export function EvalReportAbout({
  eval: assessmentEval,
  run,
  displayTimeZone,
  codeTaskType,
  isManager,
}: EvalReportAboutProps) {
  const facts: RunFact[] = [
    assessmentEval !== AssessmentEval.Code || codeTaskType === null
      ? null
      : {
          label: "Task type",
          value: CODE_TASK_TYPE_POLICIES[codeTaskType].label,
        },
    run.modelId === null ? null : { label: "Model", value: run.modelId },
    run.promptVersion === null
      ? null
      : { label: "Prompt", value: `v${run.promptVersion}` },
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
        {isManager && isEvalRerunOffered(run) ? (
          <RerunEvalButton
            eval={assessmentEval}
            label="Re-run with the current prompt"
          />
        ) : null}
      </SectionDisclosure>
    </section>
  );
}
