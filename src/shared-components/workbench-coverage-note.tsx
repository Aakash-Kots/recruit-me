import type { WorkbenchCoverageView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchCoverageNoteProps = {
  coverage: WorkbenchCoverageView;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Framed as coverage, never as a shortfall: work pushed from a local clone counts
// the same, so the share says how much the signals above can speak to, not how
// much is missing.
/** How much of the counted commit history the workbench signals observed. */
export function WorkbenchCoverageNote({ coverage }: WorkbenchCoverageNoteProps) {
  if (coverage.workbenchCommitShare === null) {
    return (
      <p className="text-muted-foreground text-xs text-pretty">
        No commits yet — the signals above cover workbench activity as it lands.
      </p>
    );
  }

  const percent = Math.round(coverage.workbenchCommitShare * 100);
  return (
    <p className="text-muted-foreground text-xs text-pretty">
      <span className="text-foreground font-mono tabular-nums">{percent}%</span> of counted commits were pushed from the workbench. Work done in
      a local clone counts the same; these signals describe the workbench share.
    </p>
  );
}
