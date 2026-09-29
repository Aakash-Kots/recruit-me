import { createHash } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { DatabaseError } from "pg";
import { describe, expect, test, vi } from "vitest";
import {
  AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS,
  AGENTIC_DEVICE_TOKEN_PREFIX,
} from "@/lib/constants/agentic-profile";
import { AgenticCaptureConsentVersion } from "@/lib/enums/agentic-profile";
import {
  AgenticDeviceUnauthorizedError,
  AgenticSetupTokenInvalidError,
} from "@/lib/errors/agentic-profile";
import { NotFoundError } from "@/lib/errors/common";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

vi.mock("@/env", () => ({
  env: { WORKBENCH_DAEMON_SECRET: "workbench-root-secret" },
}));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { mintAgenticSetupToken } = await import(
  "@/server/services/agentic-profile/mint-agentic-setup-token"
);
const { exchangeAgenticSetupToken } = await import(
  "@/server/services/agentic-profile/exchange-agentic-setup-token"
);
const { authenticateAgenticDevice } = await import(
  "@/server/services/agentic-profile/authenticate-agentic-device"
);
const { revokeAgenticDevice } = await import(
  "@/server/services/agentic-profile/revoke-agentic-device"
);
const { deriveAgenticSetupSecret, deriveAssessmentPushSecret } = await import(
  "@/server/services/workbench/helpers"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeDeviceRow = {
  id: string;
  candidateProfileId: string;
  consentVersion: string;
  cliVersion: string | null;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
  email: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROFILE_ID = "cp_1";
const CANDIDATE_EMAIL = "candidate@example.com";
const DEVICE_ID = "dev_1";
const RECEIVED_AT = new Date("2026-09-29T12:00:00.000Z");
const DEVICE_TOKEN = `${AGENTIC_DEVICE_TOKEN_PREFIX}device-token`;
const MACHINE = { hostname: "alexs-mbp", platform: "darwin", cliVersion: "0.4.0" };

const dialect = new PgDialect();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function uniqueViolation(): DatabaseError {
  const error = new DatabaseError("duplicate key", 0, "error");
  error.code = "23505";
  return error;
}

// Selects answer with the candidate's email; inserts succeed unless told to collide.
function exchangeDatabase(insert: () => unknown[] = () => []) {
  return createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Insert) return insert();
    return [{ id: PROFILE_ID, email: CANDIDATE_EMAIL }];
  });
}

async function mintSetupToken(): Promise<string> {
  const { setupToken } = await mintAgenticSetupToken({
    candidateProfileId: PROFILE_ID,
    consentVersion: AgenticCaptureConsentVersion.V1,
    database: exchangeDatabase().database,
  });
  return setupToken;
}

function deviceRowOf(overrides: Partial<FakeDeviceRow> = {}): FakeDeviceRow {
  return {
    id: DEVICE_ID,
    candidateProfileId: PROFILE_ID,
    consentVersion: AgenticCaptureConsentVersion.V1,
    cliVersion: MACHINE.cliVersion,
    lastSeenAt: RECEIVED_AT,
    revokedAt: null,
    email: CANDIDATE_EMAIL,
    ...overrides,
  };
}

function deviceDatabase(rows: FakeDeviceRow[]) {
  return createRecordingDatabase((query: RecordedQuery) =>
    query.operation === RecordedOperation.Select ? rows : [],
  );
}

function updatesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter((query) => query.operation === RecordedOperation.Update);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mintAgenticSetupToken", () => {
  test("a profile with no account behind it cannot mint", async () => {
    const { database } = createRecordingDatabase(() => []);

    await expect(
      mintAgenticSetupToken({
        candidateProfileId: PROFILE_ID,
        consentVersion: AgenticCaptureConsentVersion.V1,
        database,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("exchangeAgenticSetupToken", () => {
  test("a minted token connects a device and stores only the token's hash", async () => {
    const setupToken = await mintSetupToken();
    const { database, queries } = exchangeDatabase();

    const grant = await exchangeAgenticSetupToken({ setupToken, ...MACHINE, database });

    expect(grant.candidateEmail).toBe(CANDIDATE_EMAIL);
    expect(grant.deviceToken.startsWith(AGENTIC_DEVICE_TOKEN_PREFIX)).toBe(true);
    const [insert] = queries().filter(
      (query) => query.operation === RecordedOperation.Insert,
    );
    expect(insert?.table).toBe("agentic_capture_device");
    expect(insert?.values[0]).toMatchObject({
      id: grant.deviceId,
      candidateProfileId: PROFILE_ID,
      consentVersion: AgenticCaptureConsentVersion.V1,
      tokenHash: createHash("sha256").update(grant.deviceToken).digest("hex"),
      ...MACHINE,
    });
    expect(JSON.stringify(insert?.values)).not.toContain(grant.deviceToken);
  });

  test("a token signed under the same profile's harness secret is refused", async () => {
    const setupToken = await signHmacToken({
      payload: {
        candidateProfileId: PROFILE_ID,
        consentVersion: AgenticCaptureConsentVersion.V1,
        nonce: "nonce_1",
        expiresAt: Date.now() + 60_000,
      },
      accessSecret: deriveAssessmentPushSecret(PROFILE_ID),
    });

    await expect(
      exchangeAgenticSetupToken({
        setupToken,
        ...MACHINE,
        database: exchangeDatabase().database,
      }),
    ).rejects.toBeInstanceOf(AgenticSetupTokenInvalidError);
  });

  test("an expired token is refused", async () => {
    const setupToken = await signHmacToken({
      payload: {
        candidateProfileId: PROFILE_ID,
        consentVersion: AgenticCaptureConsentVersion.V1,
        nonce: "nonce_1",
        expiresAt: Date.now() - 1,
      },
      accessSecret: deriveAgenticSetupSecret(PROFILE_ID),
    });

    await expect(
      exchangeAgenticSetupToken({
        setupToken,
        ...MACHINE,
        database: exchangeDatabase().database,
      }),
    ).rejects.toBeInstanceOf(AgenticSetupTokenInvalidError);
  });

  test("a replayed token collides on its nonce and is refused", async () => {
    const setupToken = await mintSetupToken();
    const { database } = exchangeDatabase(() => {
      throw uniqueViolation();
    });

    await expect(
      exchangeAgenticSetupToken({ setupToken, ...MACHINE, database }),
    ).rejects.toBeInstanceOf(AgenticSetupTokenInvalidError);
  });

  test("a token whose profile lost its account is refused", async () => {
    const setupToken = await mintSetupToken();
    const { database } = createRecordingDatabase(() => []);

    await expect(
      exchangeAgenticSetupToken({ setupToken, ...MACHINE, database }),
    ).rejects.toBeInstanceOf(AgenticSetupTokenInvalidError);
  });
});

describe("authenticateAgenticDevice", () => {
  test("an active device resolves to its candidate", async () => {
    const { database } = deviceDatabase([deviceRowOf()]);

    expect(
      await authenticateAgenticDevice({
        deviceToken: DEVICE_TOKEN,
        cliVersion: MACHINE.cliVersion,
        receivedAt: RECEIVED_AT,
        database,
      }),
    ).toEqual({
      deviceId: DEVICE_ID,
      candidateProfileId: PROFILE_ID,
      consentVersion: AgenticCaptureConsentVersion.V1,
      candidateEmail: CANDIDATE_EMAIL,
    });
  });

  test("a revoked device is refused", async () => {
    const { database } = deviceDatabase([deviceRowOf({ revokedAt: RECEIVED_AT })]);

    await expect(
      authenticateAgenticDevice({
        deviceToken: DEVICE_TOKEN,
        cliVersion: null,
        receivedAt: RECEIVED_AT,
        database,
      }),
    ).rejects.toBeInstanceOf(AgenticDeviceUnauthorizedError);
  });

  test("an unknown token is refused", async () => {
    const { database } = deviceDatabase([]);

    await expect(
      authenticateAgenticDevice({
        deviceToken: DEVICE_TOKEN,
        cliVersion: null,
        receivedAt: RECEIVED_AT,
        database,
      }),
    ).rejects.toBeInstanceOf(AgenticDeviceUnauthorizedError);
  });

  test("a device seen inside the throttle on the same version writes nothing", async () => {
    const { database, queries } = deviceDatabase([deviceRowOf()]);

    await authenticateAgenticDevice({
      deviceToken: DEVICE_TOKEN,
      cliVersion: MACHINE.cliVersion,
      receivedAt: RECEIVED_AT,
      database,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(updatesOf(queries())).toEqual([]);
  });

  test("a device last seen past the throttle has its last-seen refreshed", async () => {
    const lastSeenAt = new Date(
      RECEIVED_AT.getTime() - AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS,
    );
    const { database, queries } = deviceDatabase([deviceRowOf({ lastSeenAt })]);

    await authenticateAgenticDevice({
      deviceToken: DEVICE_TOKEN,
      cliVersion: MACHINE.cliVersion,
      receivedAt: RECEIVED_AT,
      database,
    });

    await vi.waitFor(() =>
      expect(updatesOf(queries())[0]?.set).toEqual({
        lastSeenAt: RECEIVED_AT,
        cliVersion: MACHINE.cliVersion,
      }),
    );
  });

  test("a new CLI version is recorded even inside the throttle", async () => {
    const { database, queries } = deviceDatabase([deviceRowOf()]);

    await authenticateAgenticDevice({
      deviceToken: DEVICE_TOKEN,
      cliVersion: "0.5.0",
      receivedAt: RECEIVED_AT,
      database,
    });

    await vi.waitFor(() =>
      expect(updatesOf(queries())[0]?.set).toMatchObject({ cliVersion: "0.5.0" }),
    );
  });
});

describe("revokeAgenticDevice", () => {
  test("another profile's device reads as not found", async () => {
    const { database, queries } = deviceDatabase([]);

    await expect(
      revokeAgenticDevice({
        candidateProfileId: "cp_other",
        deviceId: DEVICE_ID,
        database,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(updatesOf(queries())).toEqual([]);
  });

  test("revoking stamps only a device not already revoked", async () => {
    const { database, queries } = deviceDatabase([deviceRowOf()]);

    await revokeAgenticDevice({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      database,
    });

    const [update] = updatesOf(queries());
    const where = update?.where ?? null;
    expect(update?.set?.revokedAt).toBeInstanceOf(Date);
    expect(where === null ? "" : dialect.sqlToQuery(where).sql).toContain(
      '"revoked_at" is null',
    );
  });
});
