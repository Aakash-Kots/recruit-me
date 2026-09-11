import {
  WORKBENCH_TELEMETRY_MAX_DURATION_MS,
  WORKBENCH_TERMINAL_COMMAND_MAX_CHARS,
} from "@/lib/constants/workbench";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type {
  DaemonTerminalCommandIpcEvent,
  TimedSessionEventDraft,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NUL_CHARACTER = "\u0000";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A cut after a high surrogate would leave half a pair, which jsonb refuses.
function truncateCommand(command: string): string {
  const lastCode = command.charCodeAt(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS - 1);
  const isSplitPair = lastCode >= 0xd800 && lastCode <= 0xdbff;

  return command.slice(
    0,
    isSplitPair
      ? WORKBENCH_TERMINAL_COMMAND_MAX_CHARS - 1
      : WORKBENCH_TERMINAL_COMMAND_MAX_CHARS,
  );
}

// Redacted before truncating, so a secret straddling the cut is still caught.
// The worktree is the PTY's own id, which is how the drawer names its shells.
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
  const command = redactSecrets(
    new TextDecoder().decode(bytes).replaceAll(NUL_CHARACTER, ""),
  );
  const commandTruncated = command.length > WORKBENCH_TERMINAL_COMMAND_MAX_CHARS;

  return {
    draft: {
      kind: AssessmentSessionEventKind.TerminalCommandExecuted,
      worktreeId: ptyId,
      agentSessionId: null,
      payload: {
        command: commandTruncated ? truncateCommand(command) : command,
        commandTruncated,
        exitCode,
        durationMs: Math.min(
          Math.max(0, endedAt - startedAt),
          WORKBENCH_TELEMETRY_MAX_DURATION_MS,
        ),
      },
    },
    occurredAt: new Date(startedAt),
  };
}
