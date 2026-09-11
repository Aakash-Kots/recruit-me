import { DaemonIpcEventKind } from "@/lib/enums/workbench";
import { toTerminalCommandDraft } from "@/lib/helpers/workbench/to-terminal-command-draft";
import type { DaemonIpcEvent, WorkbenchWorktree } from "@/lib/schemas";
import { readBranchPushDraft } from "./read-branch-push-draft.ts";
import type { TelemetryForwarder } from "./telemetry-forwarder.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateIpcEventHandlerInput = {
  forwarder: TelemetryForwarder;
  /** The worktrees bootstrap settled on; empty until it has. */
  readWorktrees: () => readonly WorkbenchWorktree[];
};

// /////////////////////////////////////////////
/* Handler */
// /////////////////////////////////////////////

// Never throws and never makes the caller wait: the hook that reported the
// event has already been answered, and a lost event must not become a crash.
/** Turn each shell and git hook report into a session event on the forwarder. */
export function createIpcEventHandler({
  forwarder,
  readWorktrees,
}: CreateIpcEventHandlerInput): (ipcEvent: DaemonIpcEvent) => void {
  return (ipcEvent) => {
    switch (ipcEvent.kind) {
      case DaemonIpcEventKind.TerminalCommand: {
        const { draft, occurredAt } = toTerminalCommandDraft(ipcEvent);
        forwarder.track(draft, occurredAt);
        return;
      }

      case DaemonIpcEventKind.BranchPushed:
        void readBranchPushDraft({ ipcEvent, worktrees: readWorktrees() })
          .then((draft) => {
            if (draft) forwarder.track(draft);
          })
          .catch((error: unknown) => {
            console.error("[telemetry] push not recorded", error);
          });
        return;
    }
  };
}
