import { describe, expect, test, vi } from "vitest";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { HarnessNotAuthenticatedError } from "@/lib/errors/harness";
import type { DbOrTransaction } from "@/server/db/client";

vi.mock("@/env", () => ({
  env: { WORKBENCH_DAEMON_SECRET: "workbench-root-secret" },
}));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { authenticateHarness } = await import(
  "@/server/services/harness/authenticate-harness"
);
const { mintHarnessTokens } = await import(
  "@/server/services/harness/mint-harness-tokens"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeAssessmentRow = {
  id: string;
  environment: AssessmentEnvironment;
  status: AssessmentStatus;
  submittedAt: Date | null;
  closedAt: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const SUBMITTED_AT = new Date("2026-09-12T10:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A minimal stand-in for the one `select().from().where().limit()` the service
// runs, resolving to the single assessment row it expects.
function fakeDatabase(rows: FakeAssessmentRow[]): DbOrTransaction {
  return {
    select: () => ({
      from: () => ({
        where: () => ({ limit: () => Promise.resolve(rows) }),
      }),
    }),
  } as unknown as DbOrTransaction;
}

function rowOf(overrides: Partial<FakeAssessmentRow> = {}): FakeAssessmentRow {
  return {
    id: ASSESSMENT_ID,
    environment: AssessmentEnvironment.OwnHarness,
    status: AssessmentStatus.InProgress,
    submittedAt: null,
    closedAt: null,
    ...overrides,
  };
}

async function mintPushToken(): Promise<string> {
  const { pushToken } = await mintHarnessTokens({ assessmentId: ASSESSMENT_ID });
  return pushToken;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("authenticateHarness", () => {
  test("an in-progress own-harness assessment is authenticated", async () => {
    const pushToken = await mintPushToken();

    expect(
      await authenticateHarness({
        pushToken,
        receivedAt: new Date(),
        database: fakeDatabase([rowOf()]),
      }),
    ).toEqual({ assessmentId: ASSESSMENT_ID });
  });

  test("a submitted assessment inside the grace window is authenticated", async () => {
    const pushToken = await mintPushToken();

    expect(
      await authenticateHarness({
        pushToken,
        receivedAt: new Date(
          SUBMITTED_AT.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS - 60_000,
        ),
        database: fakeDatabase([
          rowOf({
            status: AssessmentStatus.Submitted,
            submittedAt: SUBMITTED_AT,
          }),
        ]),
      }),
    ).toEqual({ assessmentId: ASSESSMENT_ID });
  });

  test("a submitted assessment past the grace window is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: new Date(
          SUBMITTED_AT.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS + 60_000,
        ),
        database: fakeDatabase([
          rowOf({
            status: AssessmentStatus.Submitted,
            submittedAt: SUBMITTED_AT,
          }),
        ]),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("a local assessment is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: new Date(),
        database: fakeDatabase([
          rowOf({ environment: AssessmentEnvironment.Local }),
        ]),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("a workbench assessment is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: new Date(),
        database: fakeDatabase([
          rowOf({ environment: AssessmentEnvironment.Workbench }),
        ]),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("a token whose signature does not match its payload is rejected", async () => {
    const pushToken = await mintPushToken();
    const [version, payload, signature] = pushToken.split(".");
    const forged = [version, payload, `${signature}x`].join(".");

    await expect(
      authenticateHarness({
        pushToken: forged,
        receivedAt: new Date(),
        database: fakeDatabase([rowOf()]),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });
});
