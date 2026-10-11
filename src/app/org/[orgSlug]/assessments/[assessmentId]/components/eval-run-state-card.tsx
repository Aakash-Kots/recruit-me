import { EvalReportReadingSkeleton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-skeleton";
import { RerunEvalButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_NOT_RUN_NOTE,
  ASSESSMENT_EVAL_RUN_STATUS_NOTES,
} from "@/lib/constants/assessment-evals";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import {
  isEvalRerunOffered,
  toEvalRerunLabel,
} from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import type { AssessmentEvalView } from "@/lib/types/assessment-evals";
import { EvalRunPillLabel } from "@/shared-components/eval-run-pill-label";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalRunStateCardProps = {
  view: AssessmentEvalView;
  isManager: boolean;
};

type EvalRunStateDetailProps = {
  view: AssessmentEvalView;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Every status but completed says in one line why there is no report yet.
function EvalRunStateDetail({ view }: EvalRunStateDetailProps) {
  const { run } = view;
  if (run === null) {
    return (
      <p className="text-muted-foreground text-sm">
        {ASSESSMENT_EVAL_NOT_RUN_NOTE}
      </p>
    );
  }
  switch (run.status) {
    case AssessmentEvalRunStatus.Completed:
      return null;
    case AssessmentEvalRunStatus.Pending:
    case AssessmentEvalRunStatus.Running:
      return (
        <p className="text-muted-foreground text-sm text-pretty">
          {view.awaitingUpstream === null
            ? ASSESSMENT_EVAL_RUN_STATUS_NOTES[run.status]
            : `Will run after ${ASSESSMENT_EVAL_CATALOG[view.awaitingUpstream].label} finishes.`}
        </p>
      );
    case AssessmentEvalRunStatus.CitationFailed:
    case AssessmentEvalRunStatus.Failed:
      return (
        <>
          <p className="text-muted-foreground text-sm text-pretty">
            {ASSESSMENT_EVAL_RUN_STATUS_NOTES[run.status]}
          </p>
          <SectionDisclosure label="Error detail">
            <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs whitespace-pre-wrap">
              {run.error}
            </pre>
          </SectionDisclosure>
        </>
      );
    case AssessmentEvalRunStatus.Skipped:
    case AssessmentEvalRunStatus.NotAssessable:
      return (
        <p className="text-muted-foreground text-sm text-pretty">
          {run.reason}
        </p>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A queued or judging run also draws the report's shape faded out beneath; the
// overview's eval tiles keep the page refreshing until the report lands.
/** Stands in for an eval report whose run has no level yet: why, and what happens next. */
export function EvalRunStateCard({ view, isManager }: EvalRunStateCardProps) {
  const pill = toEvalRunPill(view);
  const isInFlight =
    view.run?.status === AssessmentEvalRunStatus.Pending ||
    view.run?.status === AssessmentEvalRunStatus.Running;

  return (
    <div className="flex flex-col gap-8">
      <section
        aria-label="Run status"
        className="bg-muted/40 flex flex-col items-start gap-3 rounded-xl border p-5"
      >
        {pill === null ? null : <EvalRunPillLabel view={view} pill={pill} />}
        <EvalRunStateDetail view={view} />
        {isManager && isEvalRerunOffered(view.run) ? (
          <RerunEvalButton eval={view.eval} label={toEvalRerunLabel(view)} />
        ) : null}
      </section>
      {isInFlight ? (
        <div aria-hidden className="opacity-60">
          <EvalReportReadingSkeleton eval={view.eval} />
        </div>
      ) : null}
    </div>
  );
}
