"use client";

import {
  FileCode,
  FilmStrip,
  Flag,
  GitCommit,
  GitPullRequest,
  type Icon,
  Question,
  Warning,
} from "@phosphor-icons/react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { cn } from "@/lib/helpers/common/cn";
import type { EvalCitationChip } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalEvidenceChipProps = {
  evidenceId: string;
  kind: EvalCitationKind;
  chip: EvalCitationChip;
  /** Whether the pane shows this citation when nothing is selected. */
  isDefault: boolean;
};

type EvalMomentChipProps = {
  at: Date;
  chip: EvalCitationChip;
};

type CitationChipButtonProps = {
  kind: EvalCitationKind;
  chip: EvalCitationChip;
  ariaLabel: string;
  /** Null for a chip that acts rather than selects, so it has no pressed state. */
  isActive: boolean | null;
  onClick: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CITATION_KIND_ICONS: Record<EvalCitationKind, Icon> = {
  [EvalCitationKind.Code]: FileCode,
  [EvalCitationKind.CodeLines]: FileCode,
  [EvalCitationKind.Commit]: GitCommit,
  [EvalCitationKind.PullRequest]: GitPullRequest,
  [EvalCitationKind.Milestone]: Flag,
  [EvalCitationKind.Incident]: Warning,
  [EvalCitationKind.Moment]: FilmStrip,
  [EvalCitationKind.Unresolved]: Question,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CitationChipButton({
  kind,
  chip,
  ariaLabel,
  isActive,
  onClick,
}: CitationChipButtonProps) {
  const KindIcon = CITATION_KIND_ICONS[kind];

  return (
    <button
      type="button"
      title={chip.fullLabel}
      aria-label={ariaLabel}
      aria-pressed={isActive ?? undefined}
      onClick={onClick}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors outline-none focus-visible:ring-[3px]",
        isActive
          ? "border-primary bg-primary/10 text-foreground"
          : "text-muted-foreground hover:text-foreground hover:border-foreground/20",
        kind === EvalCitationKind.Unresolved && "border-dashed",
      )}
    >
      <KindIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate font-mono">{chip.label}</span>
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A pill naming one cited item, which shows it in the report's evidence pane. */
export function EvalEvidenceChip({
  evidenceId,
  kind,
  chip,
  isDefault,
}: EvalEvidenceChipProps) {
  const { selectedEvidenceId, selectEvidence } = useEvalReportUrlState();
  const isActive =
    selectedEvidenceId === null ? isDefault : selectedEvidenceId === evidenceId;

  return (
    <CitationChipButton
      kind={kind}
      chip={chip}
      ariaLabel={`Show evidence: ${chip.fullLabel}`}
      isActive={isActive}
      onClick={() => selectEvidence(evidenceId)}
    />
  );
}

// A moment is a point in the footage, so its chip opens the recording there
// instead of filling the evidence pane.
/** A pill naming a cited recording moment, which opens the recording at it. */
export function EvalMomentChip({ at, chip }: EvalMomentChipProps) {
  const { showRecordingAt } = useAssessmentDetailUrlState();

  return (
    <CitationChipButton
      kind={EvalCitationKind.Moment}
      chip={chip}
      ariaLabel={`Watch the recording: ${chip.fullLabel}`}
      isActive={null}
      onClick={() => showRecordingAt(at)}
    />
  );
}
