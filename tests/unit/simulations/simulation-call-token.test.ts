import { addSeconds } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  SIMULATION_CALL_TOKEN_AUDIENCE,
  SIMULATION_CALL_TOKEN_TTL_SECONDS,
  SIMULATION_CALL_WS_PATH,
} from "@/lib/constants/simulations";
import {
  SimulationCallCloseCode,
  SimulationCallTokenPurpose,
  SimulationConversationPurpose,
} from "@/lib/enums/simulations";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import {
  signHmacToken,
  verifyHmacToken,
} from "@/lib/helpers/common/hmac-token";
import { simulationCallTokenPayloadSchema } from "@/lib/schemas";
import {
  createRecordingDatabase,
  type QueryResponder,
  RecordedOperation,
  toWhereParams,
} from "../_recording-database";

const { databaseHolder, assertOrganizationMemberMock } = vi.hoisted(() => ({
  databaseHolder: { current: {} as unknown },
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/env", () => ({
  env: {
    BETTER_AUTH_SECRET: "simulation-call-test-secret",
    NEXT_PUBLIC_API_URL: "https://api.kismet.test",
  },
}));
vi.mock("@/server/db/client", () => ({
  get db() {
    return databaseHolder.current;
  },
  dbRead: {},
}));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

const { signSimulationCallAccess } = await import(
  "@/server/services/simulations/helpers"
);
const { authenticateSimulationCallUpgrade } = await import(
  "../../../server/lib/helpers/simulations/authenticate-simulation-call-upgrade"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeConversationRow = {
  organizationId: string;
  purpose: SimulationConversationPurpose;
  createdByUserId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCESS_SECRET = "simulation-call-test-secret";
const NOW = new Date("2026-10-01T10:00:00.000Z");
const CONVERSATION_ID = "conv_1";
const ORGANIZATION_ID = "org_1";
const CANDIDATE_ID = "usr_candidate";
const RECRUITER_ID = "usr_recruiter";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function serveConversation(rows: FakeConversationRow[]) {
  const recording = createRecordingDatabase(() => rows);
  databaseHolder.current = recording.database;
  return recording;
}

function serveFailure(error: Error) {
  const fail: QueryResponder = () => {
    throw error;
  };
  databaseHolder.current = createRecordingDatabase(fail).database;
}

async function mintToken(
  purpose: SimulationCallTokenPurpose,
  userId = CANDIDATE_ID,
): Promise<string> {
  const { token } = await signSimulationCallAccess({
    purpose,
    conversationId:
      purpose === SimulationCallTokenPurpose.Probe ? null : CONVERSATION_ID,
    userId,
    ttlSeconds: SIMULATION_CALL_TOKEN_TTL_SECONDS,
  });
  return token;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  databaseHolder.current = {};
  assertOrganizationMemberMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("signSimulationCallAccess", () => {
  test("mints a token that verifies back to the claims it was signed with", async () => {
    const access = await signSimulationCallAccess({
      purpose: SimulationCallTokenPurpose.Assessment,
      conversationId: CONVERSATION_ID,
      userId: CANDIDATE_ID,
      ttlSeconds: SIMULATION_CALL_TOKEN_TTL_SECONDS,
    });

    expect(access.conversationId).toBe(CONVERSATION_ID);
    expect(access.wsUrl).toBe(
      `wss://api.kismet.test${SIMULATION_CALL_WS_PATH}`,
    );
    await expect(
      verifyHmacToken({
        token: access.token,
        accessSecret: ACCESS_SECRET,
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toEqual({
      aud: SIMULATION_CALL_TOKEN_AUDIENCE,
      purpose: SimulationCallTokenPurpose.Assessment,
      conversationId: CONVERSATION_ID,
      userId: CANDIDATE_ID,
      expiresAt: addSeconds(NOW, SIMULATION_CALL_TOKEN_TTL_SECONDS).getTime(),
    });
  });

  test("mints a token that no longer verifies once its TTL has passed", async () => {
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);
    vi.setSystemTime(addSeconds(NOW, SIMULATION_CALL_TOKEN_TTL_SECONDS));

    await expect(
      verifyHmacToken({
        token,
        accessSecret: ACCESS_SECRET,
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toBeNull();
  });

  test("mints a token that does not verify under another secret", async () => {
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);

    await expect(
      verifyHmacToken({
        token,
        accessSecret: "another-secret",
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toBeNull();
  });

  test("rejects a correctly signed token minted for another audience", async () => {
    const token = await signHmacToken({
      payload: {
        aud: "copilot",
        purpose: SimulationCallTokenPurpose.Assessment,
        conversationId: CONVERSATION_ID,
        userId: CANDIDATE_ID,
        expiresAt: addSeconds(NOW, SIMULATION_CALL_TOKEN_TTL_SECONDS).getTime(),
      },
      accessSecret: ACCESS_SECRET,
    });

    await expect(
      verifyHmacToken({
        token,
        accessSecret: ACCESS_SECRET,
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toBeNull();
  });
});

describe("authenticateSimulationCallUpgrade", () => {
  test("refuses a malformed token as unauthorized", async () => {
    await expect(
      authenticateSimulationCallUpgrade("not-a-token"),
    ).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.Unauthorized,
    });
  });

  test("refuses an expired token as unauthorized without reading the database", async () => {
    const recording = serveConversation([]);
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);
    vi.setSystemTime(addSeconds(NOW, SIMULATION_CALL_TOKEN_TTL_SECONDS + 1));

    await expect(authenticateSimulationCallUpgrade(token)).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.Unauthorized,
    });
    expect(recording.queries()).toEqual([]);
  });

  test("lets a probe through without looking up a conversation", async () => {
    const recording = serveConversation([]);
    const token = await mintToken(SimulationCallTokenPurpose.Probe);

    await expect(
      authenticateSimulationCallUpgrade(token),
    ).resolves.toMatchObject({
      ok: true,
      claims: {
        purpose: SimulationCallTokenPurpose.Probe,
        conversationId: null,
      },
    });
    expect(recording.queries()).toEqual([]);
  });

  test("lets the candidate who owns the conversation onto their assessment call", async () => {
    const recording = serveConversation([
      {
        organizationId: ORGANIZATION_ID,
        purpose: SimulationConversationPurpose.Assessment,
        createdByUserId: CANDIDATE_ID,
      },
    ]);
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);

    await expect(
      authenticateSimulationCallUpgrade(token),
    ).resolves.toMatchObject({
      ok: true,
      claims: { conversationId: CONVERSATION_ID, userId: CANDIDATE_ID },
    });
    const [query] = recording.queries();
    expect(query?.operation).toBe(RecordedOperation.Select);
    expect(query?.table).toBe("simulation_conversation");
    expect(query && toWhereParams(query)).toEqual([CONVERSATION_ID]);
    expect(assertOrganizationMemberMock).not.toHaveBeenCalled();
  });

  test("closes as not found when the conversation is gone", async () => {
    serveConversation([]);
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);

    await expect(authenticateSimulationCallUpgrade(token)).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.NotFound,
    });
  });

  test("forbids a token held by someone other than the conversation's owner", async () => {
    serveConversation([
      {
        organizationId: ORGANIZATION_ID,
        purpose: SimulationConversationPurpose.Assessment,
        createdByUserId: "usr_someone_else",
      },
    ]);
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);

    await expect(authenticateSimulationCallUpgrade(token)).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.Forbidden,
    });
  });

  test("forbids a preview token aimed at an assessment conversation", async () => {
    serveConversation([
      {
        organizationId: ORGANIZATION_ID,
        purpose: SimulationConversationPurpose.Assessment,
        createdByUserId: RECRUITER_ID,
      },
    ]);
    const token = await mintToken(
      SimulationCallTokenPurpose.Preview,
      RECRUITER_ID,
    );

    await expect(authenticateSimulationCallUpgrade(token)).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.Forbidden,
    });
  });

  test("re-checks workspace membership for a Test call", async () => {
    serveConversation([
      {
        organizationId: ORGANIZATION_ID,
        purpose: SimulationConversationPurpose.Preview,
        createdByUserId: RECRUITER_ID,
      },
    ]);
    const token = await mintToken(
      SimulationCallTokenPurpose.Preview,
      RECRUITER_ID,
    );

    await expect(
      authenticateSimulationCallUpgrade(token),
    ).resolves.toMatchObject({
      ok: true,
    });
    expect(assertOrganizationMemberMock).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      userId: RECRUITER_ID,
    });
  });

  test("forbids a Test call once the recruiter has left the workspace", async () => {
    serveConversation([
      {
        organizationId: ORGANIZATION_ID,
        purpose: SimulationConversationPurpose.Preview,
        createdByUserId: RECRUITER_ID,
      },
    ]);
    assertOrganizationMemberMock.mockRejectedValue(
      new OrganizationMembershipRequiredError(),
    );
    const token = await mintToken(
      SimulationCallTokenPurpose.Preview,
      RECRUITER_ID,
    );

    await expect(authenticateSimulationCallUpgrade(token)).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.Forbidden,
    });
  });

  test("maps a database fault to the retryable unauthorized close", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    serveFailure(new Error("connection reset"));
    const token = await mintToken(SimulationCallTokenPurpose.Assessment);

    await expect(authenticateSimulationCallUpgrade(token)).resolves.toEqual({
      ok: false,
      code: SimulationCallCloseCode.Unauthorized,
    });
  });
});
