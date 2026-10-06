import type {
  CaptureConfigChange,
  MidSessionSettingsChange,
} from "@/lib/types/harness";
import type { WorkingWithAiCoverage } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkingWithAiCoverageNoteProps = {
  coverage: WorkingWithAiCoverage;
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

/** What changed about the capture during the attempt, so both sides read the signals with it in mind. */
export function WorkingWithAiCoverageNote({
  coverage,
}: WorkingWithAiCoverageNoteProps) {
  return (
    <div className="flex flex-col gap-1">
      <CaptureConfigChangeLine change={coverage.captureConfigChange} />
      <MidSessionSettingsChangeLine
        change={coverage.midSessionSettingsChange}
      />
      {coverage.snapshotsUnavailable ? (
        <p className="text-muted-foreground text-xs text-pretty">
          Working-tree snapshots were unavailable.
        </p>
      ) : null}
    </div>
  );
}
