import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { buildTerminalCommandPayload } from "@/lib/helpers/workbench/build-terminal-command-payload";
import type {
  DaemonTerminalCommandIpcEvent,
  TimedSessionEventDraft,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The worktree is the PTY's own id, which is how the drawer names its shells;
// redaction, truncation and the duration clamp all live in the shared payload core.
/** Turn a shell hook's command report into a `terminal_command_executed` draft. */
export function toTerminalCommandDraft({
  ptyId,
  commandBase64,
  exitCode,
  startedAt,
  endedAt,
}: DaemonTerminalCommandIpcEvent): TimedSessionEventDraft {
  const bytes = Uint8Array.from(atob(commandBase64), (character) =>
    character.charCodeAt(0),
  );
  // Non-fatal decoding turns invalid UTF-8 into U+FFFD instead of throwing.
  const command = new TextDecoder().decode(bytes);

  return {
    draft: {
      kind: AssessmentSessionEventKind.TerminalCommandExecuted,
      worktreeId: ptyId,
      agentSessionId: null,
      payload: buildTerminalCommandPayload({
        command,
        exitCode,
        startedAtMs: startedAt,
        endedAtMs: endedAt,
      }),
    },
    occurredAt: new Date(startedAt),
  };
}
