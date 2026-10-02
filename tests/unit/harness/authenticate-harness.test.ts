import { describe, expect, test, vi } from "vitest";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { HarnessTokenPurpose } from "@/lib/enums/harness";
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
const { mintHarnessRepoToken } = await import(
  "@/server/services/harness/mint-harness-repo-token"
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
  disclosureVersion: number | null;
  acceptedAt: Date | null;
  screenRecordingRequired: boolean;
};

type FakeJoinedRow = {
  row: FakeAssessmentRow;
  captureSettingsSha: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const SUBMITTED_AT = new Date("2026-09-12T10:00:00.000Z");
const ACCEPTED_AT = new Date("2026-09-12T08:00:00.000Z");
const CAPTURE_SETTINGS_SHA = "a1b2c3d";
const REPO_TOKEN_TTL_MS = 60 * 60 * 1000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A minimal stand-in for the one `select().from().leftJoin().where().limit()`
// the service runs, resolving to the assessment joined to its repository.
function fakeDatabase(
  rows: FakeAssessmentRow[],
  captureSettingsSha: string | null = null,
): DbOrTransaction {
  const joined: FakeJoinedRow[] = rows.map((row) => ({
    row,
    captureSettingsSha,
  }));
  return {
    select: () => ({
      from: () => ({
        leftJoin: () => ({
          where: () => ({ limit: () => Promise.resolve(joined) }),
        }),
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
    disclosureVersion: AssessmentDisclosureVersion.V5,
    acceptedAt: ACCEPTED_AT,
    screenRecordingRequired: true,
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
    ).toEqual({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Push,
      isCaptureCommitted: false,
      disclosureVersion: AssessmentDisclosureVersion.V5,
      acceptedAt: ACCEPTED_AT,
      isScreenRecorded: true,
      status: AssessmentStatus.InProgress,
    });
  });

  test("an assessment with no acceptedAt carries null through", async () => {
    const pushToken = await mintPushToken();

    const harness = await authenticateHarness({
      pushToken,
      receivedAt: new Date(),
      database: fakeDatabase([rowOf({ acceptedAt: null })]),
    });

    expect(harness.acceptedAt).toBeNull();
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
    ).toEqual({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Push,
      isCaptureCommitted: false,
      disclosureVersion: AssessmentDisclosureVersion.V5,
      acceptedAt: ACCEPTED_AT,
      isScreenRecorded: true,
      status: AssessmentStatus.Submitted,
    });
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

  test("a committed repo token is authenticated as the repo channel", async () => {
    const repoToken = await mintHarnessRepoToken({
      assessmentId: ASSESSMENT_ID,
      expiresAt: Date.now() + REPO_TOKEN_TTL_MS,
    });

    expect(
      await authenticateHarness({
        pushToken: repoToken,
        receivedAt: new Date(),
        database: fakeDatabase([rowOf()], CAPTURE_SETTINGS_SHA),
      }),
    ).toEqual({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Repo,
      isCaptureCommitted: true,
      disclosureVersion: AssessmentDisclosureVersion.V5,
      acceptedAt: ACCEPTED_AT,
      isScreenRecorded: true,
      status: AssessmentStatus.InProgress,
    });
  });

  test("a repo token is rejected once the ingest window closes", async () => {
    const repoToken = await mintHarnessRepoToken({
      assessmentId: ASSESSMENT_ID,
      expiresAt: Date.now() + REPO_TOKEN_TTL_MS,
    });

    await expect(
      authenticateHarness({
        pushToken: repoToken,
        receivedAt: new Date(
          SUBMITTED_AT.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS + 60_000,
        ),
        database: fakeDatabase(
          [
            rowOf({
              status: AssessmentStatus.Submitted,
              submittedAt: SUBMITTED_AT,
            }),
          ],
          CAPTURE_SETTINGS_SHA,
        ),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("a setup token is never accepted as a push token", async () => {
    const { setupToken } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });

    await expect(
      authenticateHarness({
        pushToken: setupToken,
        receivedAt: new Date(),
        database: fakeDatabase([rowOf()]),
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
