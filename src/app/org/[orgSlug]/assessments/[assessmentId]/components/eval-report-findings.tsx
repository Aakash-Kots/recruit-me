import type { Icon } from "@phosphor-icons/react";
import { CheckCircle, Warning } from "@phosphor-icons/react/ssr";
import { EvalCrossLink } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-cross-link";
import { EvalEvidenceChipRow } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-chip-row";
import { EVAL_LINE_AUTHOR_LABELS } from "@/lib/constants/eval-incidents";
import { AssessmentEval, EvalFindingTone } from "@/lib/enums/assessment-evals";
import { CodeIssueTraceStatus } from "@/lib/enums/eval-incidents";
import { TourTarget } from "@/lib/enums/onboarding";
import { cn } from "@/lib/helpers/common/cn";
import { toIncidentEvidenceId } from "@/lib/helpers/eval-incidents/steering-report";
import type {
  EvalEvidenceChipContext,
  EvalReportFinding,
} from "@/lib/types/assessment-evals";
import type { CodeIssueTraces } from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportFindingsProps = {
  /** Weakest first. */
  concerns: EvalReportFinding[];
  /** Strongest first. */
  strengths: EvalReportFinding[];
  chipContext: EvalEvidenceChipContext;
  /** Who Steering found wrote each of Code's issues. */
  issueTraces: CodeIssueTraces;
};

type FindingListProps = {
  tone: EvalFindingTone;
  findings: EvalReportFinding[];
  chipContext: EvalEvidenceChipContext;
  /** Null for strengths, which aren't issues. */
  issueTraces: CodeIssueTraces | null;
};

type ConcernAuthorLineProps = {
  issueTraces: CodeIssueTraces;
  position: number;
};

/** How one kind of finding is headed and drawn. */
type FindingToneStyle = {
  id: string;
  title: string;
  emptyNote: string;
  icon: Icon;
  cardClassName: string;
  iconClassName: string;
  /** Set on the one list a guided tour spotlights. */
  tourTarget: TourTarget | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FINDING_TONE_STYLES: Record<EvalFindingTone, FindingToneStyle> = {
  [EvalFindingTone.Concern]: {
    id: "concerns",
    title: "Concerns",
    emptyNote: "The eval raised no concerns.",
    icon: Warning,
    cardClassName: "border-status-amber/40 bg-status-amber-muted/40",
    iconClassName: "text-status-amber",
    tourTarget: TourTarget.EvalReportConcerns,
  },
  [EvalFindingTone.Strength]: {
    id: "strengths",
    title: "Strengths",
    emptyNote: "The eval named no strengths.",
    icon: CheckCircle,
    cardClassName: "",
    iconClassName: "text-primary",
    tourTarget: null,
  },
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A concern is the issue at its judge position; an agent-written one links to
// the incident that shows how it got in.
function ConcernAuthorLine({ issueTraces, position }: ConcernAuthorLineProps) {
  switch (issueTraces.status) {
    case CodeIssueTraceStatus.None:
      return null;
    case CodeIssueTraceStatus.Tracing:
      return (
        <p className="text-muted-foreground text-xs">Tracing who wrote it…</p>
      );
    case CodeIssueTraceStatus.Traced: {
      // Code's concerns are its first issues in order, and issue ids are 1-based.
      const trace = issueTraces.byIssueId[`I${position + 1}`];
      if (trace === undefined) return null;
      return (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-muted-foreground text-xs">
            {EVAL_LINE_AUTHOR_LABELS[trace.author]}
          </p>
          {trace.incidentKey === null ? null : (
            <EvalCrossLink
              eval={AssessmentEval.Steering}
              evidenceId={toIncidentEvidenceId(trace.incidentKey)}
              label="How this happened →"
            />
          )}
        </div>
      );
    }
  }
}

function FindingList({
  tone,
  findings,
  chipContext,
  issueTraces,
}: FindingListProps) {
  const style = FINDING_TONE_STYLES[tone];
  const FindingIcon = style.icon;

  return (
    <section
      id={style.id}
      aria-labelledby={`${style.id}-heading`}
      data-tour={style.tourTarget ?? undefined}
      className="flex scroll-mt-18 flex-col gap-3"
    >
      <h2
        id={`${style.id}-heading`}
        className="flex items-baseline gap-2 text-base font-semibold"
      >
        {style.title}
        <span className="text-muted-foreground text-sm font-normal tabular-nums">
          {findings.length}
        </span>
      </h2>
      {findings.length === 0 ? (
        <p className="text-muted-foreground text-sm">{style.emptyNote}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {findings.map((finding) => (
            <li
              key={finding.position}
              className={cn(
                "flex gap-3 rounded-xl border p-4",
                style.cardClassName,
              )}
            >
              <FindingIcon
                aria-hidden
                weight="fill"
                className={cn("mt-0.5 size-4 shrink-0", style.iconClassName)}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <p className="text-sm text-pretty">{finding.text}</p>
                {issueTraces === null ? null : (
                  <ConcernAuthorLine
                    issueTraces={issueTraces}
                    position={finding.position}
                  />
                )}
                <EvalEvidenceChipRow
                  evidence={finding.evidence}
                  chipContext={chipContext}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Concerns lead because they are what a reviewer has to go and check.
/** An eval report's findings: concerns weakest first, then strengths strongest first. */
export function EvalReportFindings({
  concerns,
  strengths,
  chipContext,
  issueTraces,
}: EvalReportFindingsProps) {
  return (
    <>
      <FindingList
        tone={EvalFindingTone.Concern}
        findings={concerns}
        chipContext={chipContext}
        issueTraces={issueTraces}
      />
      <FindingList
        tone={EvalFindingTone.Strength}
        findings={strengths}
        chipContext={chipContext}
        issueTraces={null}
      />
    </>
  );
}
