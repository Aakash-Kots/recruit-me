import { buildPreviewHostEnv } from "@/lib/helpers/workbench/build-preview-host-env";
import type { BuildTerminalShellEnvInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Built from scratch rather than filtered, so the allow-list has no deletion
// step: the daemon's own env holds every sandbox secret, and a PTY that
// inherited it would hand the candidate all of them.
/** The complete environment one worktree's shell is spawned with. */
export function buildTerminalShellEnv({
  worktreeId,
  processEnv,
}: BuildTerminalShellEnvInput): Record<string, string> {
  return {
    PATH: processEnv.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    HOME: processEnv.HOME ?? "/home/user",
    USER: processEnv.USER ?? "user",
    SHELL: "/bin/bash",
    // A non-UTF-8 locale mangles every non-ASCII filename the candidate sees.
    LANG: processEnv.LANG ?? "C.UTF-8",
    TERM: "xterm-256color",
    // xterm.js renders 24-bit colour; without this most modern CLIs downgrade.
    COLORTERM: "truecolor",
    // Set from scratch rather than inherited: the credential design assumes a
    // failed auth errors out instead of hanging on a prompt nothing can answer.
    GIT_TERMINAL_PROMPT: "0",
    WORKBENCH_PTY_ID: worktreeId,
    ...buildPreviewHostEnv(),
  };
}
