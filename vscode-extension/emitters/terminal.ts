import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { buildTerminalCommandPayload } from "@/lib/helpers/workbench/build-terminal-command-payload";
import type { TimedSessionEventDraft } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One finished shell command as the editor's shell-integration API reports it. */
export type TerminalCommandReading = {
  command: string;
  exitCode: number | null;
  startedAtMs: number;
  endedAtMs: number;
  worktreeId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Redaction, truncation and the duration clamp live in the shared payload core,
// so the extension and the sandbox daemon record a command the same way.
/** Map one shell-integration command report to a terminal-command draft. */
export function toTerminalCommandDraft({
  command,
  exitCode,
  startedAtMs,
  endedAtMs,
  worktreeId,
}: TerminalCommandReading): TimedSessionEventDraft {
  return {
    draft: {
      kind: AssessmentSessionEventKind.TerminalCommandExecuted,
      worktreeId,
      agentSessionId: null,
      payload: buildTerminalCommandPayload({
        command,
        exitCode,
        startedAtMs,
        endedAtMs,
      }),
    },
    occurredAt: new Date(startedAtMs),
  };
}
