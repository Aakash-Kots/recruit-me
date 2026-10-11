import { Eye, Warning } from "@phosphor-icons/react/ssr";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { StatusTone } from "@/lib/enums/status";
import { isAgentCodeReview } from "@/lib/helpers/assessment-evals/is-agent-code-review";
import type {
  AssessmentEvalRunView,
  EvalScopeReading,
} from "@/lib/types/assessment-evals";
import { AlertBanner } from "@/shared-components/alert-banner";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportCoverageProps = {
  eval: AssessmentEval;
  run: AssessmentEvalRunView;
  scope: EvalScopeReading;
};

type UnreadFileListProps = {
  eval: AssessmentEval;
  run: AssessmentEvalRunView;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function UnreadFileList({ eval: assessmentEval, run }: UnreadFileListProps) {
  if (run.unreviewedPaths.length === 0) return null;

  return (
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
              <span className="text-muted-foreground">{unreviewed.path}</span>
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
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Sits right under the verdict and turns amber when the view was narrow, so a
// reader weighs a low level against how much of the work the eval actually saw.
/** What part of the submission a run judged, flagged when it was too little to take the level at face value. */
export function EvalReportCoverage({
  eval: assessmentEval,
  run,
  scope,
}: EvalReportCoverageProps) {
  if (scope.lines.length === 0 && run.unreviewedPaths.length === 0) return null;

  return (
    <section aria-label="Coverage" className="flex flex-col gap-3">
      <AlertBanner
        tone={scope.isNarrow ? StatusTone.Amber : StatusTone.Gray}
        icon={scope.isNarrow ? Warning : Eye}
      >
        <div className="flex flex-col gap-1">
          {scope.isNarrow ? (
            <p className="font-medium">
              This eval saw only part of the work. Weigh its result with that in
              mind.
            </p>
          ) : null}
          {scope.lines.map((line) => (
            <p
              key={line}
              className={
                scope.isNarrow
                  ? "text-pretty"
                  : "text-muted-foreground text-pretty"
              }
            >
              {line}
            </p>
          ))}
        </div>
      </AlertBanner>
      <UnreadFileList eval={assessmentEval} run={run} />
    </section>
  );
}
