import { buildPreviewHostEnv } from "@/lib/helpers/workbench/build-preview-host-env";
import type { BuildAgentEnvInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Built from scratch rather than filtered, the same way the PTY's env is: the
// daemon's own env holds every sandbox secret, and an agent subprocess that
// inherited it would hand the candidate's Bash tool all of them. The one thing
// it adds over the shell env is the Claude token; the one it omits is
// WORKBENCH_PTY_ID, so the shell command hook stays dormant for the agent.
/** The complete environment the Claude Agent subprocess is spawned with. */
export function buildAgentEnv({
  credentialToken,
  processEnv,
}: BuildAgentEnvInput): Record<string, string> {
  return {
    PATH: processEnv.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    HOME: processEnv.HOME ?? "/home/user",
    USER: processEnv.USER ?? "user",
    SHELL: "/bin/bash",
    // A non-UTF-8 locale mangles every non-ASCII filename the agent reads.
    LANG: processEnv.LANG ?? "C.UTF-8",
    TERM: "xterm-256color",
    CLAUDE_CODE_OAUTH_TOKEN: credentialToken,
    // Parity with the PTY: a dev server the agent starts must bind and accept the
    // forwarded Host too, so its preview is reachable like a terminal-started one.
    ...buildPreviewHostEnv(),
  };
}
