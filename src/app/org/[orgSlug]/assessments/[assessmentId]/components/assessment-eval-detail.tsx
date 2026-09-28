import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { EvalCitationList } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-citation-list";
import { EvalDimensionChart } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-dimension-chart";
import { RerunEvalButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import { EvalRunPillLabel } from "@/shared-components/eval-run-pill-label";
import { SectionDisclosure } from "@/shared-components/section-disclosure";
import {
  ASSESSMENT_EVAL_AI_WAITING_NOTE,
  ASSESSMENT_EVAL_NOT_RUN_NOTE,
  ASSESSMENT_EVAL_PROMPT_VERSIONS,
  ASSESSMENT_EVAL_RUN_STATUS_NOTES,
} from "@/lib/constants/assessment-evals";
import { CODE_QUALITY_AGENT_PROMPT_VERSION } from "@/lib/constants/code-review";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalLevelMeterSize,
} from "@/lib/enums/assessment-evals";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { isEvalRerunOffered } from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  AssessmentEvalClaimView,
  AssessmentEvalDimensionView,
  AssessmentEvalRunView,
  AssessmentEvalView,
  CompletedEvalRunView,
} from "@/lib/types/assessment-evals";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentEvalDetailProps = {
  view: AssessmentEvalView;
  detail: AssessmentBusinessDetail;
  isManager: boolean;
};

type EvalRunHeaderProps = {
  view: AssessmentEvalView;
  displayTimeZone: string;
};

type EvalRunNoteProps = {
  view: AssessmentEvalView;
};

type EvalLevelBlockProps = {
  eval: AssessmentEval;
  run: CompletedEvalRunView;
};

type EvalDimensionListProps = {
  dimensions: AssessmentEvalDimensionView[];
  displayTimeZone: string;
};

type EvalClaimListProps = {
  title: string;
  claims: AssessmentEvalClaimView[];
  displayTimeZone: string;
};

type EvalScopeProps = {
  eval: AssessmentEval;
  run: AssessmentEvalRunView;
  detail: AssessmentBusinessDetail;
};

type IsAgentCodeReviewInput = {
  eval: AssessmentEval;
  run: AssessmentEvalRunView;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Other evals are already past v1, so the version alone doesn't say which reviewer ran.
/** Whether a run was a code-quality review by the agent reviewer rather than the diff judge. */
function isAgentCodeReview({ eval: assessmentEval, run }: IsAgentCodeReviewInput): boolean {
  return (
    assessmentEval === AssessmentEval.CodeQuality &&
    run.promptVersion !== null &&
    run.promptVersion >= CODE_QUALITY_AGENT_PROMPT_VERSION
  );
}

// Only what the eval actually read goes here, so a reader can tell a low level
// from a narrow view of the work.
/** The lines saying what part of the submission a run judged. */
function listEvalScopeLines({
  eval: assessmentEval,
  run,
  detail,
}: EvalScopeProps): string[] {
  switch (assessmentEval) {
    case AssessmentEval.CodeQuality: {
      const isAgent = isAgentCodeReview({ eval: assessmentEval, run });
      const range =
        run.baseSha === null || detail.submissionHeadSha === null
          ? null
          : `${run.baseSha.slice(0, SHORT_SHA_LENGTH)}…${detail.submissionHeadSha.slice(0, SHORT_SHA_LENGTH)}`;
      if (isAgent) {
        return [
          range === null ? null : `Reviewed ${range}.`,
          run.wasTruncated
            ? "The review hit its step or cost limit before finishing."
            : null,
        ].filter((line) => line !== null);
      }
      return [
        range === null ? null : `Diffed ${range}.`,
        run.wasTruncated
          ? `The diff was over the review budget, so ${pluralize(run.unreviewedPaths.length, "file")} went unread.`
          : null,
      ].filter((line) => line !== null);
    }
    case AssessmentEval.AiCollaboration:
      return run.judgedSessionCount === null
        ? []
        : [`${pluralize(run.judgedSessionCount, "session")} judged.`];
    case AssessmentEval.EngineeringProcess:
      if (detail.format !== AssessmentFormat.Timed) return [];
      return [
        detail.collectionReason === AssessmentCollectionReason.TimeExpired
          ? "Timed. The work was collected at time-up."
          : "Timed. The candidate submitted before time-up.",
        detail.afterDeadlineCommitCount === 0
          ? null
          : `${pluralize(detail.afterDeadlineCommitCount, "commit")} after time-up, not evaluated.`,
      ].filter((line) => line !== null);
    case AssessmentEval.Runnability:
      return [];
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalRunHeader({
  view,
  displayTimeZone,
}: EvalRunHeaderProps) {
  const pill = toEvalRunPill(view);
  const { run } = view;
  const metaParts =
    run === null
      ? []
      : [
          run.modelId,
          run.promptVersion === null ? null : `prompt v${run.promptVersion}`,
          run.attempt > 1 ? `attempt ${run.attempt}` : null,
          run.completedAt === null
            ? null
            : formatDateTime({
                value: run.completedAt,
                timeZone: displayTimeZone,
              }),
        ].filter((part) => part !== null);

  return (
    <div className="flex flex-col items-start gap-2">
      {pill === null ? null : <EvalRunPillLabel view={view} pill={pill} />}
      {metaParts.length === 0 ? null : (
        <p className="text-muted-foreground font-mono text-xs">
          {metaParts.join(" · ")}
        </p>
      )}
    </div>
  );
}

// Every status but completed says in one line why there is no level to show.
function EvalRunNote({ view }: EvalRunNoteProps) {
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
          {view.eval === AssessmentEval.AiCollaboration &&
          run.status === AssessmentEvalRunStatus.Running
            ? ASSESSMENT_EVAL_AI_WAITING_NOTE
            : ASSESSMENT_EVAL_RUN_STATUS_NOTES[run.status]}
        </p>
      );
    case AssessmentEvalRunStatus.CitationFailed:
    case AssessmentEvalRunStatus.Failed:
      return (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm text-pretty">
            {ASSESSMENT_EVAL_RUN_STATUS_NOTES[run.status]}
          </p>
          <SectionDisclosure label="Error detail">
            <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs whitespace-pre-wrap">
              {run.error}
            </pre>
          </SectionDisclosure>
        </div>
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

function EvalLevelBlock({ eval: assessmentEval, run }: EvalLevelBlockProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <EvalLevelMeter level={run.level} />
        <span className="text-base font-semibold tabular-nums">
          Level {run.level} · {run.levelLabel}
        </span>
      </div>
      <p className="text-sm text-pretty">{run.summary}</p>
      {run.isPromptStale ? (
        <p className="text-muted-foreground text-xs text-pretty">
          Judged under prompt v{run.promptVersion}; this eval now runs v
          {ASSESSMENT_EVAL_PROMPT_VERSIONS[assessmentEval]}.
        </p>
      ) : null}
    </div>
  );
}

function EvalDimensionList({
  dimensions,
  displayTimeZone,
}: EvalDimensionListProps) {
  return (
    <AssessmentDetailBlock title="Dimensions">
      <EvalDimensionChart
        rows={dimensions.map(({ label, level, descriptor }) => ({
          label,
          level,
          descriptor,
        }))}
      />
      <ol className="flex flex-col gap-5">
        {dimensions.map((dimension) => (
          <li key={dimension.key} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{dimension.label}</span>
              <span className="ml-auto flex items-center gap-2">
                <EvalLevelMeter
                  level={dimension.level}
                  size={EvalLevelMeterSize.Compact}
                />
                <span className="text-muted-foreground text-xs tabular-nums">
                  {dimension.level}
                </span>
              </span>
            </div>
            {dimension.descriptor === null ? null : (
              <p className="text-muted-foreground text-xs text-pretty">
                {dimension.descriptor}
              </p>
            )}
            <p className="text-sm text-pretty">{dimension.rationale}</p>
            <EvalCitationList
              citations={dimension.citations}
              displayTimeZone={displayTimeZone}
            />
          </li>
        ))}
      </ol>
    </AssessmentDetailBlock>
  );
}

function EvalClaimList({ title, claims, displayTimeZone }: EvalClaimListProps) {
  if (claims.length === 0) return null;

  return (
    <AssessmentDetailBlock title={title}>
      <ul className="flex flex-col gap-4">
        {claims.map((claim, position) => (
          <li key={position} className="flex flex-col gap-1.5">
            <p className="text-sm text-pretty">{claim.text}</p>
            <EvalCitationList
              citations={claim.citations}
              displayTimeZone={displayTimeZone}
            />
          </li>
        ))}
      </ul>
    </AssessmentDetailBlock>
  );
}

function EvalScope({ eval: assessmentEval, run, detail }: EvalScopeProps) {
  const lines = listEvalScopeLines({ eval: assessmentEval, run, detail });
  if (lines.length === 0 && run.unreviewedPaths.length === 0) return null;

  return (
    <AssessmentDetailBlock title="Scope">
      {lines.map((line) => (
        <p key={line} className="text-muted-foreground text-sm text-pretty">
          {line}
        </p>
      ))}
      {run.unreviewedPaths.length === 0 ? null : (
        <SectionDisclosure
          label={
            isAgentCodeReview({ eval: assessmentEval, run })
              ? "Changed files the reviewer never opened"
              : "Unread files"
          }
        >
          <ul className="flex flex-col gap-1">
            {run.unreviewedPaths.map((unreviewed) => (
              <li key={unreviewed.path} className="font-mono text-xs break-all">
                {unreviewed.href === null ? (
                  <span className="text-muted-foreground">
                    {unreviewed.path}
                  </span>
                ) : (
                  <a
                    href={unreviewed.href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    {unreviewed.path}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </SectionDisclosure>
      )}
    </AssessmentDetailBlock>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One eval's side sheet: its level and summary, graded dimensions, cited claims and scope. */
export function AssessmentEvalDetail({
  view,
  detail,
  isManager,
}: AssessmentEvalDetailProps) {
  const { run } = view;
  const { displayTimeZone } = detail;

  return (
    <div className="flex flex-col gap-8">
      <EvalRunHeader view={view} displayTimeZone={displayTimeZone} />
      {run?.status === AssessmentEvalRunStatus.Completed ? (
        <>
          <EvalLevelBlock eval={view.eval} run={run} />
          {run.dimensions.length === 0 ? null : (
            <EvalDimensionList
              dimensions={run.dimensions}
              displayTimeZone={displayTimeZone}
            />
          )}
          <EvalClaimList
            title="Strengths"
            claims={run.strengths}
            displayTimeZone={displayTimeZone}
          />
          <EvalClaimList
            title="Concerns"
            claims={run.concerns}
            displayTimeZone={displayTimeZone}
          />
        </>
      ) : (
        <EvalRunNote view={view} />
      )}
      {run === null ? null : (
        <EvalScope eval={view.eval} run={run} detail={detail} />
      )}
      {isManager && isEvalRerunOffered(run) ? (
        <RerunEvalButton
          eval={view.eval}
          label={
            run?.status === AssessmentEvalRunStatus.Completed
              ? "Re-run with the current prompt"
              : "Re-run"
          }
        />
      ) : null}
    </div>
  );
}
