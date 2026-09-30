import { QueueableEval } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/queueable-eval";
import { EvalEvidenceContent } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-content";
import { EvalEvidencePane } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-pane";
import { EvalReportAbout } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-about";
import { EvalReportCoverage } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-coverage";
import { EvalReportFindings } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-findings";
import { EvalReportObservedWorkflow } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-observed-workflow";
import { EvalReportScorecard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-scorecard";
import { EvalReportVerdict } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-verdict";
import { EvalRunStateCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-run-state-card";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import { buildEvalReport } from "@/lib/helpers/assessment-evals/build-eval-report";
import { describeEvalScope } from "@/lib/helpers/assessment-evals/describe-eval-scope";
import type {
  AssessmentEvalView,
  CompletedEvalRunView,
  EvalEvidencePaneEntry,
} from "@/lib/types/assessment-evals";
import type { AssessmentRecordingPlayback } from "@/lib/types/assessment-recordings";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportPanelProps = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  view: AssessmentEvalView;
  /** The work-session recording, shared with the answer board; only observed workflow plays it. */
  playbackPromise: Promise<AssessmentRecordingPlayback | null>;
  isManager: boolean;
};

type EvalReportBodyProps = Omit<EvalReportPanelProps, "playbackPromise"> & {
  playback: AssessmentRecordingPlayback | null;
};

type CompletedEvalReportProps = Omit<EvalReportBodyProps, "view"> & {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Two columns at lg (reading, evidence) and one below, where the evidence pane
// becomes a bottom sheet opened by a chip.
function CompletedEvalReport({
  organizationId,
  detail,
  eval: assessmentEval,
  run,
  playback,
  isManager,
}: CompletedEvalReportProps) {
  const report = buildEvalReport(run);
  const scope = describeEvalScope({ eval: assessmentEval, run, detail });
  const observedWorkflow = run.observedWorkflow;
  const chipContext = {
    defaultEvidenceId: report.evidence[0]?.id ?? null,
    displayTimeZone: detail.displayTimeZone,
    clockStartedAt: observedWorkflow?.clockStartedAt ?? null,
  };
  const paneEntries: EvalEvidencePaneEntry[] = report.evidence.map(
    (evidence) => ({
      id: evidence.id,
      momentAt:
        evidence.citation.kind === EvalCitationKind.RecordingMoment
          ? evidence.citation.at
          : null,
      content: (
        <EvalEvidenceContent
          evidence={evidence}
          displayTimeZone={detail.displayTimeZone}
          recording={observedWorkflow}
        />
      ),
    }),
  );
  const isPlayable =
    playback !== null && playback.stamp?.footageDeletedAt == null;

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
          chipContext={chipContext}
        />
        <EvalReportFindings
          concerns={report.concerns}
          strengths={report.strengths}
          chipContext={chipContext}
        />
        {observedWorkflow === null ? null : (
          <EvalReportObservedWorkflow observedWorkflow={observedWorkflow} />
        )}
        <EvalReportAbout
          eval={assessmentEval}
          run={run}
          displayTimeZone={detail.displayTimeZone}
          isManager={isManager}
        />
      </div>
      <EvalEvidencePane
        entries={paneEntries}
        recording={
          isPlayable
            ? { organizationId, assessmentId: detail.id, playback }
            : null
        }
      />
    </div>
  );
}

function EvalReportBody({ view, ...props }: EvalReportBodyProps) {
  const { run } = view;
  if (run?.status !== AssessmentEvalRunStatus.Completed) {
    return (
      <div className="max-w-3xl">
        <EvalRunStateCard view={view} isManager={props.isManager} />
      </div>
    );
  }

  return <CompletedEvalReport {...props} eval={view.eval} run={run} />;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One eval's report on the assessment page: what it concluded, why, and the evidence behind it. */
export async function EvalReportPanel({
  playbackPromise,
  view,
  isManager,
  ...props
}: EvalReportPanelProps) {
  const playback =
    view.eval === AssessmentEval.ObservedWorkflow
      ? await playbackPromise
      : null;

  return (
    <QueueableEval
      view={view}
      isManager={isManager}
      render={(shown) => (
        <EvalReportBody
          {...props}
          view={shown}
          playback={playback}
          isManager={isManager}
        />
      )}
    />
  );
}
