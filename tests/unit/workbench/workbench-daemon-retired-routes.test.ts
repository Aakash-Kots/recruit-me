import { beforeEach, describe, expect, test, vi } from "vitest";
import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";

const { authenticateSandboxMock } = vi.hoisted(() => ({
  authenticateSandboxMock: vi.fn(),
}));

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/workbench/authenticate-sandbox", () => ({
  authenticateSandbox: authenticateSandboxMock,
}));
vi.mock("@/server/services/workbench/load-daemon-bootstrap", () => ({}));
vi.mock("@/server/services/workbench/mint-git-credentials", () => ({}));
vi.mock("@/server/services/workbench/record-daemon-heartbeat", () => ({}));

const { workbenchDaemonRoutes } = await import(
  "../../../server/routes/workbench-daemon"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RETIRED_POST_PATHS = [
  "/telemetry",
  "/agent-credentials",
  "/agent-credentials/invalid",
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function postAsDaemon(path: string): Promise<Response> {
  return Promise.resolve(
    workbenchDaemonRoutes.request(path, {
      method: "POST",
      headers: {
        Authorization: "Bearer daemon-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    }),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("workbench daemon retired routes", () => {
  beforeEach(() => {
    authenticateSandboxMock.mockReset();
    authenticateSandboxMock.mockResolvedValue({
      sandboxId: "sbx_1",
      assessmentId: "asm_1",
      providerSandboxId: "e2b_1",
      status: WorkbenchSandboxStatus.Running,
    });
  });

  test.each(RETIRED_POST_PATHS)("%s is gone", async (path) => {
    const response = await postAsDaemon(path);

    expect(response.status).toBe(404);
  });
});
