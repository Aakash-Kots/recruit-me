import type {
  CaptureConfigChange,
  MidSessionSettingsChange,
} from "@/lib/types/harness";
import type { WorkbenchCoverageView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchCoverageNoteProps = {
  coverage: WorkbenchCoverageView;
};

type CaptureConfigChangeLineProps = {
  change: CaptureConfigChange | null;
};

type MidSessionSettingsChangeLineProps = {
  change: MidSessionSettingsChange | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHORT_SHA_LENGTH = 7;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Stated as a fact, not an accusation: the candidate may edit the capture config,
// and the change is simply visible to both sides.
/** One line naming the commit that changed the committed capture configuration. */
function CaptureConfigChangeLine({ change }: CaptureConfigChangeLineProps) {
  if (change === null) return null;
  return (
    <p className="text-muted-foreground text-xs text-pretty">
      The capture configuration was changed in commit{" "}
      <code className="text-foreground font-mono">
        {change.sha.slice(0, SHORT_SHA_LENGTH)}
      </code>
      .
    </p>
  );
}

// Hooks live in these files, so an edit mid-session can change what was captured
// from then on; like the commit line, it is stated as a fact both sides see.
/** One line noting that Claude Code's settings changed while a session ran. */
function MidSessionSettingsChangeLine({
  change,
}: MidSessionSettingsChangeLineProps) {
  if (change === null) return null;
  return (
    <p className="text-muted-foreground text-xs text-pretty">
      Claude Code settings
      {change.path === null ? null : (
        <>
          {" "}
          (<code className="text-foreground font-mono">{change.path}</code>)
        </>
      )}{" "}
      were changed during a session.
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Framed as coverage, never as a shortfall: work pushed from a local clone counts
// the same, so the share says how much the signals above can speak to, not how
// much is missing.
/** How much of the counted commit history the workbench signals observed. */
export function WorkbenchCoverageNote({ coverage }: WorkbenchCoverageNoteProps) {
  return (
    <div className="flex flex-col gap-1">
      {coverage.workbenchCommitShare === null ? (
        <p className="text-muted-foreground text-xs text-pretty">
          No commits yet — the signals above cover workbench activity as it lands.
        </p>
      ) : (
        <p className="text-muted-foreground text-xs text-pretty">
          <span className="text-foreground font-mono tabular-nums">
            {Math.round(coverage.workbenchCommitShare * 100)}%
          </span>{" "}
          of counted commits were pushed from the workbench. Work done in a local
          clone counts the same; these signals describe the workbench share.
        </p>
      )}
      <CaptureConfigChangeLine change={coverage.captureConfigChange} />
      <MidSessionSettingsChangeLine change={coverage.midSessionSettingsChange} />
      {coverage.snapshotsUnavailable ? (
        <p className="text-muted-foreground text-xs text-pretty">
          Working-tree snapshots were unavailable.
        </p>
      ) : null}
    </div>
  );
}
