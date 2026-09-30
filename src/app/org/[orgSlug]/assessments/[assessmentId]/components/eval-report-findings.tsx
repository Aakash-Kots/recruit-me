import type { Icon } from "@phosphor-icons/react";
import { CheckCircle, Warning } from "@phosphor-icons/react/ssr";
import { EvalEvidenceChipRow } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-chip-row";
import { EvalFindingTone } from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import { cn } from "@/lib/helpers/common/cn";
import type {
  EvalEvidenceChipContext,
  EvalReportFinding,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportFindingsProps = {
  /** Weakest first. */
  concerns: EvalReportFinding[];
  /** Strongest first. */
  strengths: EvalReportFinding[];
  chipContext: EvalEvidenceChipContext;
};

type FindingListProps = {
  tone: EvalFindingTone;
  findings: EvalReportFinding[];
  chipContext: EvalEvidenceChipContext;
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

function FindingList({ tone, findings, chipContext }: FindingListProps) {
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
}: EvalReportFindingsProps) {
  return (
    <>
      <FindingList
        tone={EvalFindingTone.Concern}
        findings={concerns}
        chipContext={chipContext}
      />
      <FindingList
        tone={EvalFindingTone.Strength}
        findings={strengths}
        chipContext={chipContext}
      />
    </>
  );
}
