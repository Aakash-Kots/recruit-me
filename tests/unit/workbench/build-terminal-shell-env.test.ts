import { describe, expect, test } from "vitest";
import { buildTerminalShellEnv } from "@/lib/helpers/workbench/build-terminal-shell-env";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The daemon is started with the per-sandbox secrets in its own environment, so
// this is what an inherited environment would actually hand the candidate.
const DAEMON_ENV: Readonly<Record<string, string | undefined>> = {
  PATH: "/home/user/.bun/bin:/usr/bin:/bin",
  HOME: "/home/user",
  USER: "user",
  WORKBENCH_DAEMON_TOKEN: "daemon-token-1",
  WORKBENCH_ACCESS_SECRET: "access-secret-1",
  E2B_API_KEY: "e2b-key-1",
  BUN_PTY_LIB: "/home/user/daemon/librust_pty.so",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildTerminalShellEnv", () => {
  test("no daemon secret survives into the shell", () => {
    const shellEnv = buildTerminalShellEnv({
      worktreeId: "wt_main",
      processEnv: DAEMON_ENV,
    });

    for (const value of Object.values(shellEnv)) {
      expect(value).not.toContain("daemon-token-1");
      expect(value).not.toContain("access-secret-1");
      expect(value).not.toContain("e2b-key-1");
    }
  });

  // Built from scratch rather than filtered, so a key nobody thought about is
  // absent by construction rather than by a deletion someone has to remember.
  test("only the allow-listed keys are present", () => {
    expect(
      Object.keys(
        buildTerminalShellEnv({
          worktreeId: "wt_main",
          processEnv: DAEMON_ENV,
        }),
      ).sort(),
    ).toEqual([
      "COLORTERM",
      "GIT_TERMINAL_PROMPT",
      "HOME",
      "HOST",
      "LANG",
      "PATH",
      "SHELL",
      "TERM",
      "USER",
      "WORKBENCH_PTY_ID",
      "__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS",
    ]);
  });

  // A dev server bound to loopback is not forwarded, so a candidate's app must
  // bind every interface for its preview to be reachable.
  test("the shell asks servers to bind every interface", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_main", processEnv: DAEMON_ENV })
        .HOST,
    ).toBe("0.0.0.0");
  });

  // Vite rejects a Host it does not recognise, and the preview arrives on a
  // forwarded subdomain, so the whole domain has to be trusted.
  test("Vite is told to trust the forwarded preview domain", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_main", processEnv: DAEMON_ENV })
        .__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS,
    ).toBe(".e2b.app");
  });

  test("the shell learns which worktree it belongs to", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_spike", processEnv: DAEMON_ENV })
        .WORKBENCH_PTY_ID,
    ).toBe("wt_spike");
  });

  test("TERM names what xterm.js actually emulates", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_main", processEnv: DAEMON_ENV })
        .TERM,
    ).toBe("xterm-256color");
  });

  // A non-UTF-8 locale mangles every non-ASCII filename in the clone.
  test("an image that sets no locale still gets a UTF-8 one", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_main", processEnv: DAEMON_ENV })
        .LANG,
    ).toBe("C.UTF-8");
  });

  test("a locale the image does set is kept", () => {
    expect(
      buildTerminalShellEnv({
        worktreeId: "wt_main",
        processEnv: { ...DAEMON_ENV, LANG: "en_GB.UTF-8" },
      }).LANG,
    ).toBe("en_GB.UTF-8");
  });

  // The credential design assumes a failed auth errors out rather than hanging
  // on a prompt nothing in the sandbox can answer.
  test("git never prompts, even when the daemon's own env forgot to say so", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_main", processEnv: DAEMON_ENV })
        .GIT_TERMINAL_PROMPT,
    ).toBe("0");
  });

  test("PATH is inherited, so bun and claude are on it", () => {
    expect(
      buildTerminalShellEnv({ worktreeId: "wt_main", processEnv: DAEMON_ENV })
        .PATH,
    ).toBe("/home/user/.bun/bin:/usr/bin:/bin");
  });

  test("a daemon with no PATH still gets a usable one", () => {
    expect(
      buildTerminalShellEnv({
        worktreeId: "wt_main",
        processEnv: { ...DAEMON_ENV, PATH: undefined },
      }).PATH,
    ).toBe("/usr/local/bin:/usr/bin:/bin");
  });
});
