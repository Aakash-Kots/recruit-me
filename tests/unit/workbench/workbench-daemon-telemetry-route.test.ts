import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  SandboxPurpose,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";

const { authenticateSandboxMock, ingestTelemetryBatchMock } = vi.hoisted(() => ({
  authenticateSandboxMock: vi.fn(),
  ingestTelemetryBatchMock: vi.fn(),
}));

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/workbench/authenticate-sandbox", () => ({
  authenticateSandbox: authenticateSandboxMock,
}));
vi.mock("@/server/services/workbench/ingest-telemetry-batch", () => ({
  ingestTelemetryBatch: ingestTelemetryBatchMock,
}));
vi.mock("@/server/services/workbench/mark-agent-credential-invalid", () => ({}));
vi.mock("@/server/services/workbench/save-agent-credential", () => ({}));
vi.mock("@/server/services/workbench/helpers", () => ({}));
vi.mock("@/server/services/workbench/load-daemon-bootstrap", () => ({}));
vi.mock("@/server/services/workbench/mint-git-credentials", () => ({}));
vi.mock("@/server/services/workbench/record-daemon-heartbeat", () => ({}));

const { workbenchDaemonRoutes } = await import("../../../server/routes/workbench-daemon");

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BATCH = {
  sentAt: "2026-09-28T10:00:00.000Z",
  events: [{ kind: "file_saved" }, { kind: "terminal_command" }],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function authenticateAs(purpose: SandboxPurpose): void {
  authenticateSandboxMock.mockResolvedValue({
    sandboxId: `sbx_${purpose}`,
    assessmentId: "asm_1",
    providerSandboxId: "e2b_1",
    status: WorkbenchSandboxStatus.Running,
    purpose,
  });
}

function postTelemetry(): Promise<Response> {
  return Promise.resolve(
    workbenchDaemonRoutes.request("/telemetry", {
      method: "POST",
      headers: {
        Authorization: "Bearer daemon-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(BATCH),
    }),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("workbench daemon /telemetry", () => {
  beforeEach(() => {
    authenticateSandboxMock.mockReset();
    ingestTelemetryBatchMock.mockReset();
  });

  test("a follow-up box's batch is acknowledged and nothing is stored", async () => {
    authenticateAs(SandboxPurpose.FollowUp);

    const response = await postTelemetry();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: { acceptedCount: 0, duplicateCount: 0, rejectedCount: 2 },
    });
    expect(ingestTelemetryBatchMock).not.toHaveBeenCalled();
  });
});
