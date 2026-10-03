import { describe, expect, test, vi } from "vitest";
import { CAPTURE_LATE_GRACE_MS } from "@/lib/constants/capture";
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

type FakeScope = {
  id: string;
  disclosureVersion: number;
  startedAt: Date;
  endedAt: Date | null;
};

type FakeJoinedRow = {
  row: FakeAssessmentRow;
  captureSettingsSha: string | null;
  scope: FakeScope | null;
};

type FakeDatabaseInput = {
  row: FakeAssessmentRow;
  /** The attempt's capture scope; null for an attempt accepted before scopes existed. */
  scope?: FakeScope | null;
  captureSettingsSha?: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const SUBMITTED_AT = new Date("2026-09-12T10:00:00.000Z");
const ACCEPTED_AT = new Date("2026-09-12T08:00:00.000Z");
const CANCELLED_AT = new Date("2026-09-12T10:10:00.000Z");
const CAPTURE_SETTINGS_SHA = "a1b2c3d";
const SCOPE_ID = "scope_1";
const REPO_TOKEN_TTL_MS = 60 * 60 * 1000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A minimal stand-in for the one `select().from().leftJoin().leftJoin().where().limit()`
// the service runs, resolving to the assessment joined to its repository and scope.
function fakeDatabase({
  row,
  scope = scopeOf(),
  captureSettingsSha = null,
}: FakeDatabaseInput): DbOrTransaction {
  const joined: FakeJoinedRow[] = [{ row, captureSettingsSha, scope }];
  return {
    select: () => ({
      from: () => ({
        leftJoin: () => ({
          leftJoin: () => ({
            where: () => ({ limit: () => Promise.resolve(joined) }),
          }),
        }),
      }),
    }),
  } as unknown as DbOrTransaction;
}

function scopeOf(overrides: Partial<FakeScope> = {}): FakeScope {
  return {
    id: SCOPE_ID,
    disclosureVersion: AssessmentDisclosureVersion.V5,
    startedAt: ACCEPTED_AT,
    endedAt: null,
    ...overrides,
  };
}

function afterSubmit(offsetMs: number): Date {
  return new Date(SUBMITTED_AT.getTime() + offsetMs);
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
  const { pushToken } = await mintHarnessTokens({
    assessmentId: ASSESSMENT_ID,
  });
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
        database: fakeDatabase({ row: rowOf() }),
      }),
    ).toEqual({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Push,
      isCaptureCommitted: false,
      disclosureVersion: AssessmentDisclosureVersion.V5,
      acceptedAt: ACCEPTED_AT,
      isScreenRecorded: true,
      status: AssessmentStatus.InProgress,
      scopeId: SCOPE_ID,
      scopeStartedAt: ACCEPTED_AT,
      scopeEndedAt: null,
    });
  });

  test("an assessment with no acceptedAt carries null through", async () => {
    const pushToken = await mintPushToken();

    const harness = await authenticateHarness({
      pushToken,
      receivedAt: new Date(),
      database: fakeDatabase({ row: rowOf({ acceptedAt: null }) }),
    });

    expect(harness.acceptedAt).toBeNull();
  });

  test("a submitted assessment inside the grace window is authenticated", async () => {
    const pushToken = await mintPushToken();

    const harness = await authenticateHarness({
      pushToken,
      receivedAt: afterSubmit(CAPTURE_LATE_GRACE_MS - 60_000),
      database: fakeDatabase({
        row: rowOf({
          status: AssessmentStatus.Submitted,
          submittedAt: SUBMITTED_AT,
        }),
        scope: scopeOf({ endedAt: SUBMITTED_AT }),
      }),
    });

    expect(harness).toMatchObject({
      status: AssessmentStatus.Submitted,
      scopeEndedAt: SUBMITTED_AT,
    });
  });

  test("a submitted assessment past the grace window is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: afterSubmit(CAPTURE_LATE_GRACE_MS + 60_000),
        database: fakeDatabase({
          row: rowOf({
            status: AssessmentStatus.Submitted,
            submittedAt: SUBMITTED_AT,
          }),
          scope: scopeOf({ endedAt: SUBMITTED_AT }),
        }),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("a cancel after the submit restarts the grace from the cancel", async () => {
    const pushToken = await mintPushToken();

    const harness = await authenticateHarness({
      pushToken,
      receivedAt: afterSubmit(CAPTURE_LATE_GRACE_MS + 60_000),
      database: fakeDatabase({
        row: rowOf({
          status: AssessmentStatus.Cancelled,
          submittedAt: SUBMITTED_AT,
          closedAt: CANCELLED_AT,
        }),
        scope: scopeOf({ endedAt: CANCELLED_AT }),
      }),
    });

    expect(harness.status).toBe(AssessmentStatus.Cancelled);
  });

  test.each([AssessmentStatus.Accepted, AssessmentStatus.Ready])(
    "an attempt %s but not yet started is rejected",
    async (status) => {
      const pushToken = await mintPushToken();

      await expect(
        authenticateHarness({
          pushToken,
          receivedAt: new Date(),
          database: fakeDatabase({ row: rowOf({ status }) }),
        }),
      ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
    },
  );

  test("an attempt with no capture scope is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: new Date(),
        database: fakeDatabase({ row: rowOf(), scope: null }),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("the disclosure comes from the scope, not the attempt row", async () => {
    const pushToken = await mintPushToken();

    const harness = await authenticateHarness({
      pushToken,
      receivedAt: new Date(),
      database: fakeDatabase({
        row: rowOf({ disclosureVersion: AssessmentDisclosureVersion.V3 }),
        scope: scopeOf({ disclosureVersion: AssessmentDisclosureVersion.V8 }),
      }),
    });

    expect(harness.disclosureVersion).toBe(AssessmentDisclosureVersion.V8);
  });

  test("a local assessment is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: new Date(),
        database: fakeDatabase({
          row: rowOf({ environment: AssessmentEnvironment.Local }),
        }),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });

  test("a workbench assessment is rejected", async () => {
    const pushToken = await mintPushToken();

    await expect(
      authenticateHarness({
        pushToken,
        receivedAt: new Date(),
        database: fakeDatabase({
          row: rowOf({ environment: AssessmentEnvironment.Workbench }),
        }),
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
        database: fakeDatabase({
          row: rowOf(),
          captureSettingsSha: CAPTURE_SETTINGS_SHA,
        }),
      }),
    ).toEqual({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Repo,
      isCaptureCommitted: true,
      disclosureVersion: AssessmentDisclosureVersion.V5,
      acceptedAt: ACCEPTED_AT,
      isScreenRecorded: true,
      status: AssessmentStatus.InProgress,
      scopeId: SCOPE_ID,
      scopeStartedAt: ACCEPTED_AT,
      scopeEndedAt: null,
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
        receivedAt: afterSubmit(CAPTURE_LATE_GRACE_MS + 60_000),
        database: fakeDatabase({
          row: rowOf({
            status: AssessmentStatus.Submitted,
            submittedAt: SUBMITTED_AT,
          }),
          scope: scopeOf({ endedAt: SUBMITTED_AT }),
          captureSettingsSha: CAPTURE_SETTINGS_SHA,
        }),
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
        database: fakeDatabase({ row: rowOf() }),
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
        database: fakeDatabase({ row: rowOf() }),
      }),
    ).rejects.toBeInstanceOf(HarnessNotAuthenticatedError);
  });
});
