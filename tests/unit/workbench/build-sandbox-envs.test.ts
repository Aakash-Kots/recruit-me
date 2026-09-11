import { describe, expect, test, vi } from "vitest";

vi.mock("@/env", () => ({
  env: { WORKBENCH_DAEMON_SECRET: "workbench-root-secret" },
}));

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

  // The derived secret is handed to the sandbox; the root secret never is.
  test("nothing the sandbox is given carries the root secret", () => {
    const envs = buildSandboxEnvs(ENVS_INPUT);

    for (const value of Object.values(envs)) {
      expect(value).not.toContain("workbench-root-secret");
    }
  });
});
