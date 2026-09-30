"use client";

import {
  ChatText,
  ChatsCircle,
  FileCode,
  Flag,
  GitCommit,
  GitPullRequest,
  type Icon,
  Lightning,
  PlayCircle,
  Question,
} from "@phosphor-icons/react";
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

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CITATION_KIND_ICONS: Record<EvalCitationKind, Icon> = {
  [EvalCitationKind.Code]: FileCode,
  [EvalCitationKind.CodeLines]: FileCode,
  [EvalCitationKind.Prompt]: ChatText,
  [EvalCitationKind.Event]: Lightning,
  [EvalCitationKind.Message]: ChatsCircle,
  [EvalCitationKind.Commit]: GitCommit,
  [EvalCitationKind.PullRequest]: GitPullRequest,
  [EvalCitationKind.Milestone]: Flag,
  [EvalCitationKind.RecordingMoment]: PlayCircle,
  [EvalCitationKind.Unresolved]: Question,
};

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
  const { selection, selectEvidence } = useEvalReportUrlState();
  const isActive =
    selection === null ? isDefault : selection.evidenceId === evidenceId;
  const KindIcon = CITATION_KIND_ICONS[kind];

  return (
    <button
      type="button"
      title={chip.fullLabel}
      aria-label={`Show evidence: ${chip.fullLabel}`}
      aria-pressed={isActive}
      onClick={() => selectEvidence(evidenceId)}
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
