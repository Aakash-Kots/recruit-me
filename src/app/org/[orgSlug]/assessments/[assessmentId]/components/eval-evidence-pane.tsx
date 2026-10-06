"use client";

import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import { useIsWideLayout } from "@/hooks/use-is-wide-layout";
import { TourTarget } from "@/lib/enums/onboarding";
import type { EvalEvidencePaneEntry } from "@/lib/types/assessment-evals";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/shadcn-components/sheet";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalEvidencePaneProps = {
  /** In reading order; the first is shown when nothing is selected. */
  entries: EvalEvidencePaneEntry[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Wide screens keep the pane beside the report, pinned to the top of the
// inspector's scroll, showing the top concern's first citation until the
// reviewer picks another; narrow ones open it only on a pick.
/** An eval report's evidence pane: the selected citation in full. */
export function EvalEvidencePane({ entries }: EvalEvidencePaneProps) {
  const { selectedEvidenceId, clearSelection } = useEvalReportUrlState();
  const isWide = useIsWideLayout();
  const entry =
    entries.find((candidate) => candidate.id === selectedEvidenceId) ??
    entries[0] ??
    null;
  const body =
    entry === null ? (
      <p className="text-muted-foreground text-sm">
        This eval cited no evidence.
      </p>
    ) : (
      entry.content
    );

  if (isWide) {
    return (
      <aside
        aria-labelledby="eval-evidence-heading"
        data-tour={TourTarget.EvalEvidencePane}
        className="sticky top-24 flex max-h-[calc(100svh-7.5rem)] flex-col gap-4 self-start overflow-y-auto rounded-xl border p-4"
      >
        <h2 id="eval-evidence-heading" className="text-sm font-medium">
          Evidence
        </h2>
        {body}
      </aside>
    );
  }

  return (
    <Sheet
      open={selectedEvidenceId !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) clearSelection();
      }}
    >
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Evidence</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-6">{body}</div>
      </SheetContent>
    </Sheet>
  );
}
