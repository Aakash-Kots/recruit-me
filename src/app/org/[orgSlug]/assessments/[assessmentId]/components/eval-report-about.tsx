import { RerunEvalButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  ASSESSMENT_EVAL_RUN_STATUS_LABELS,
} from "@/lib/constants/assessment-evals";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { EVAL_INCIDENT_KIND_LABELS } from "@/lib/constants/eval-incidents";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  isEvalRerunOffered,
  toEvalRerunLabel,
} from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { describeSteeringRate } from "@/lib/helpers/eval-incidents/steering-report";
import type {
  CompletedEvalRunView,
  EvalCalibrationLevels,
  EvalRunAttemptSummary,
} from "@/lib/types/assessment-evals";
import type { EvalIncidentView } from "@/lib/types/eval-incidents";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportAboutProps = {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
  calibrationLevels: EvalCalibrationLevels | null;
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

type CalibrationOnlyDataProps = {
  run: CompletedEvalRunView;
  calibrationLevels: EvalCalibrationLevels | null;
  displayTimeZone: string;
};

type CalibrationIncidentRowProps = {
  incident: EvalIncidentView;
  displayTimeZone: string;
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

function formatPromptVersion(version: number | null): string {
  return version === null ? "None" : `v${version}`;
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

function CalibrationIncidentRow({
  incident,
  displayTimeZone,
}: CalibrationIncidentRowProps) {
  const times = [incident.startedAt, incident.endedAt]
    .map((value) => formatDateTime({ value, timeZone: displayTimeZone }))
    .join(" – ");
  const outcomes = incident.outcomes
    .map(({ dimension, outcome }) => `${dimension}: ${outcome}`)
    .join(", ");

  return (
    <li className="flex flex-col gap-1.5">
      <p className="font-mono text-xs leading-5 break-all">
        {[
          incident.key,
          EVAL_INCIDENT_KIND_LABELS[incident.evidence.kind],
          times,
          outcomes,
          incident.recording?.status ?? "recording not checked",
        ].join(" · ")}
      </p>
      <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs">
        {JSON.stringify(
          {
            evidence: incident.evidence,
            recording: incident.recording,
            answers: incident.answers,
          },
          null,
          2,
        )}
      </pre>
    </li>
  );
}

// The one place a calibrating Steering level shows, so it stays folded and
// managers-only: raw data for checking the eval, not for reading a candidate.
function CalibrationOnlyData({
  run,
  calibrationLevels,
  displayTimeZone,
}: CalibrationOnlyDataProps) {
  const levelFacts: RunFact[] =
    calibrationLevels === null
      ? []
      : [
          { label: "Overall", value: `Level ${calibrationLevels.level}` },
          ...calibrationLevels.dimensions.map((hidden) => {
            const rate = describeSteeringRate(
              run.dimensions.find(({ key }) => key === hidden.key) ?? {
                key: hidden.key,
                rate: null,
              },
            );
            return {
              label: hidden.label,
              value: [
                hidden.level === null ? "No level" : `Level ${hidden.level}`,
                rate?.headline ?? null,
                rate?.partialNote ?? null,
                rate?.unknownNote ?? null,
              ]
                .filter((part) => part !== null)
                .join(" · "),
            };
          }),
        ];
  const inputFacts: RunFact[] = [
    { label: "Session record", value: run.sessionRecordId ?? "None" },
    {
      label: "Upstream attempts",
      value:
        run.upstreamAttempts === null
          ? "None"
          : JSON.stringify(run.upstreamAttempts),
    },
    {
      label: "Judge prompt",
      value: formatPromptVersion(run.promptVersion),
    },
    {
      label: "Narrative prompt",
      value: formatPromptVersion(run.narrativePromptVersion),
    },
    {
      label: "Recording check prompt",
      value: formatPromptVersion(run.recordingPromptVersion),
    },
  ];

  return (
    <div className="mt-4">
      <SectionDisclosure label="Calibration only">
        <div className="flex flex-col gap-6">
          {levelFacts.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground text-sm">Hidden levels</p>
              <RunFactList facts={levelFacts} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground text-sm">Inputs</p>
            <RunFactList facts={inputFacts} />
          </div>
          {run.incidents.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground text-sm">Incidents</p>
              <ul className="flex flex-col gap-4">
                {run.incidents.map((incident) => (
                  <CalibrationIncidentRow
                    key={incident.key}
                    incident={incident}
                    displayTimeZone={displayTimeZone}
                  />
                ))}
              </ul>
            </div>
          )}
        </div>
      </SectionDisclosure>
    </div>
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
  calibrationLevels,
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
        {isManager && assessmentEval === AssessmentEval.Steering ? (
          <CalibrationOnlyData
            run={run}
            calibrationLevels={calibrationLevels}
            displayTimeZone={displayTimeZone}
          />
        ) : null}
      </SectionDisclosure>
    </section>
  );
}
