import { AssessmentSessionEventKind, TelemetrySurface } from "@/lib/enums/workbench";
import type { SessionEventDraft } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The editor window's presence at the moment a heartbeat is due. */
export type PresenceReading = {
  visible: boolean;
  focused: boolean;
  worktreeId: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The editor is the only surface the extension observes, so every heartbeat it
// sends names the editor; the workbench distinguishes agent/terminal/diff panes.
/** Map one presence reading to a workbench-heartbeat draft. */
export function toHeartbeatDraft({
  visible,
  focused,
  worktreeId,
}: PresenceReading): SessionEventDraft {
  return {
    kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
    worktreeId,
    agentSessionId: null,
    payload: { visible, focused, activeSurface: TelemetrySurface.Editor },
  };
}
