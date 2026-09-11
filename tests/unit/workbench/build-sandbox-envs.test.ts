import { describe, expect, test, vi } from "vitest";

vi.mock("@/env", () => ({
  env: {
    WORKBENCH_DAEMON_SECRET: "workbench-root-secret",
    WORKBENCH_API_PUBLIC_URL: "https://tunnel.example.com",
  },
}));

// `helpers.ts` imports the db client for a default parameter elsewhere in the
// module; `buildSandboxEnvs` never touches it, so a bare stub keeps this a unit.
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { buildSandboxEnvs } = await import("@/server/services/workbench/helpers");

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENVS_INPUT = {
  assessmentId: "asm_1",
  sandboxId: "sbx_1",
  daemonToken: "token-1",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildSandboxEnvs", () => {
  test("the same sandbox derives the same access secret every time", () => {
    expect(buildSandboxEnvs(ENVS_INPUT).WORKBENCH_ACCESS_SECRET).toBe(
      buildSandboxEnvs(ENVS_INPUT).WORKBENCH_ACCESS_SECRET,
    );
  });

  test("two sandboxes never share an access secret", () => {
    expect(buildSandboxEnvs(ENVS_INPUT).WORKBENCH_ACCESS_SECRET).not.toBe(
      buildSandboxEnvs({ ...ENVS_INPUT, sandboxId: "sbx_2" })
        .WORKBENCH_ACCESS_SECRET,
    );
  });

  // The clone is the daemon's first call, so a sandbox with no public API origin
  // is one that can never bootstrap: it must fail while it is still being made.
  test("the sandbox is told where to reach the API", () => {
    expect(buildSandboxEnvs(ENVS_INPUT).WORKBENCH_API_PUBLIC_URL).toBe(
      "https://tunnel.example.com",
    );
  });

  // The derived secret is handed to the sandbox; the root secret never is.
  test("nothing the sandbox is given carries the root secret", () => {
    const envs = buildSandboxEnvs(ENVS_INPUT);

    for (const value of Object.values(envs)) {
      expect(value).not.toContain("workbench-root-secret");
    }
  });
});
