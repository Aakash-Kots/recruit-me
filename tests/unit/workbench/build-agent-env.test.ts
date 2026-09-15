import { describe, expect, test } from "vitest";
import { buildAgentEnv } from "@/lib/helpers/workbench/build-agent-env";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The daemon is started with the per-sandbox secrets in its own environment, so
// this is what an inherited environment would actually hand the agent's tools.
const DAEMON_ENV: Readonly<Record<string, string | undefined>> = {
  PATH: "/home/user/.bun/bin:/usr/bin:/bin",
  HOME: "/home/user",
  USER: "user",
  WORKBENCH_DAEMON_TOKEN: "daemon-token-1",
  WORKBENCH_ACCESS_SECRET: "access-secret-1",
  E2B_API_KEY: "e2b-key-1",
};

const TOKEN = "sk-ant-oat-agent-token-1";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAgentEnv", () => {
  test("no daemon secret survives into the agent's environment", () => {
    const agentEnv = buildAgentEnv({
      credentialToken: TOKEN,
      processEnv: DAEMON_ENV,
    });

    for (const [key, value] of Object.entries(agentEnv)) {
      if (key === "CLAUDE_CODE_OAUTH_TOKEN") continue;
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
        buildAgentEnv({ credentialToken: TOKEN, processEnv: DAEMON_ENV }),
      ).sort(),
    ).toEqual([
      "CLAUDE_CODE_OAUTH_TOKEN",
      "HOME",
      "HOST",
      "LANG",
      "PATH",
      "SHELL",
      "TERM",
      "USER",
      "__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS",
    ]);
  });

  // Unlike the shell env, the agent gets no WORKBENCH_PTY_ID, so the command
  // hook that records terminal commands never fires for the agent's Bash calls.
  test("the shell command hook stays dormant for the agent", () => {
    expect(
      buildAgentEnv({ credentialToken: TOKEN, processEnv: DAEMON_ENV }),
    ).not.toHaveProperty("WORKBENCH_PTY_ID");
  });

  test("the credential token is passed as the OAuth token", () => {
    expect(
      buildAgentEnv({ credentialToken: TOKEN, processEnv: DAEMON_ENV })
        .CLAUDE_CODE_OAUTH_TOKEN,
    ).toBe(TOKEN);
  });

  test("PATH is inherited, so bun and claude are on it", () => {
    expect(
      buildAgentEnv({ credentialToken: TOKEN, processEnv: DAEMON_ENV }).PATH,
    ).toBe("/home/user/.bun/bin:/usr/bin:/bin");
  });

  test("a daemon with no PATH still gets a usable one", () => {
    expect(
      buildAgentEnv({
        credentialToken: TOKEN,
        processEnv: { ...DAEMON_ENV, PATH: undefined },
      }).PATH,
    ).toBe("/usr/local/bin:/usr/bin:/bin");
  });

  // A non-UTF-8 locale mangles every non-ASCII filename the agent reads.
  test("an image that sets no locale still gets a UTF-8 one", () => {
    expect(
      buildAgentEnv({ credentialToken: TOKEN, processEnv: DAEMON_ENV }).LANG,
    ).toBe("C.UTF-8");
  });
});
