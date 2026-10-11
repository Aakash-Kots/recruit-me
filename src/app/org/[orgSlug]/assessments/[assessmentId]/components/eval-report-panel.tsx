import { QueueableEval } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/queueable-eval";
import { EvalEvidenceContent } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-content";
import { EvalEvidencePane } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-pane";
import { EvalIncidentEvidenceContent } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-incident-evidence";
import { EvalReportAbout } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-about";
import { EvalReportCoverage } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-coverage";
import { EvalReportFindings } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-findings";
import { EvalReportIncidents } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-incidents";
import { EvalReportScorecard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-scorecard";
import { EvalReportVerdict } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-verdict";
import { EvalRunStateCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-run-state-card";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import { buildEvalReport } from "@/lib/helpers/assessment-evals/build-eval-report";
import { describeEvalScope } from "@/lib/helpers/assessment-evals/describe-eval-scope";
import type {
  AssessmentEvalView,
  CompletedEvalRunView,
  EvalCalibrationLevels,
  EvalEvidencePaneEntry,
} from "@/lib/types/assessment-evals";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import type { CodeIssueTraces } from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportPanelProps = {
  detail: AssessmentBusinessDetail;
  view: AssessmentEvalView;
  isManager: boolean;
  /** Who Steering found wrote each of Code's issues, which Code's concerns show. */
  issueTraces: CodeIssueTraces;
};

type CompletedEvalReportProps = Omit<EvalReportPanelProps, "view"> & {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
  calibrationLevels: EvalCalibrationLevels | null;
  awaitingUpstream: AssessmentEval | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Two columns at lg (reading, evidence) and one below, where the evidence pane
// becomes a bottom sheet opened by a chip.
function CompletedEvalReport({
  detail,
  eval: assessmentEval,
  run,
  calibrationLevels,
  awaitingUpstream,
  isManager,
  issueTraces,
}: CompletedEvalReportProps) {
  const report = buildEvalReport(run);
  const scope = describeEvalScope({ eval: assessmentEval, run, detail });
  // Incidents come first, so a Steering report opens on its first incident.
  const paneEntries: EvalEvidencePaneEntry[] = [
    ...report.incidents.map(({ id, incident }) => ({
      id,
      content: (
        <EvalIncidentEvidenceContent
          incident={incident}
          displayTimeZone={detail.displayTimeZone}
        />
      ),
    })),
    ...report.evidence.map((evidence) => ({
      id: evidence.id,
      content: (
        <EvalEvidenceContent
          evidence={evidence}
          displayTimeZone={detail.displayTimeZone}
        />
      ),
    })),
  ];
  const chipContext = {
    defaultEvidenceId: paneEntries[0]?.id ?? null,
    displayTimeZone: detail.displayTimeZone,
  };
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
      <div
        data-tour={TourTarget.EvalReportColumn}
        className="flex min-w-0 flex-col gap-10"
      >
        <div className="flex flex-col gap-6">
          <EvalReportVerdict
            eval={assessmentEval}
            run={run}
            verdict={report.verdict}
          />
          <EvalReportCoverage eval={assessmentEval} run={run} scope={scope} />
        </div>
        <EvalReportScorecard
          dimensions={report.dimensions}
          calibrationLevels={calibrationLevels}
          chipContext={chipContext}
        />
        {assessmentEval === AssessmentEval.Steering ? (
          <EvalReportIncidents
            incidents={run.incidents}
            defaultEvidenceId={chipContext.defaultEvidenceId}
            displayTimeZone={detail.displayTimeZone}
          />
        ) : (
          <EvalReportFindings
            concerns={report.concerns}
            strengths={report.strengths}
            chipContext={chipContext}
            issueTraces={issueTraces}
          />
        )}
        <EvalReportAbout
          eval={assessmentEval}
          run={run}
          calibrationLevels={calibrationLevels}
          awaitingUpstream={awaitingUpstream}
          displayTimeZone={detail.displayTimeZone}
          isManager={isManager}
        />
      </div>
      <EvalEvidencePane entries={paneEntries} />
    </div>
  );
}

function EvalReportBody({ view, ...props }: EvalReportPanelProps) {
  const { run } = view;
  if (run?.status !== AssessmentEvalRunStatus.Completed) {
    return (
      <div className="max-w-3xl">
        <EvalRunStateCard view={view} isManager={props.isManager} />
      </div>
    );
  }

  return (
    <CompletedEvalReport
      {...props}
      eval={view.eval}
      run={run}
      calibrationLevels={view.calibrationLevels}
      awaitingUpstream={view.awaitingUpstream}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One eval's report on the assessment page: what it concluded, why, and the evidence behind it. */
export function EvalReportPanel({
  view,
  isManager,
  ...props
}: EvalReportPanelProps) {
  return (
    <QueueableEval
      view={view}
      isManager={isManager}
      render={(shown) => (
        <EvalReportBody {...props} view={shown} isManager={isManager} />
      )}
    />
  );
}
