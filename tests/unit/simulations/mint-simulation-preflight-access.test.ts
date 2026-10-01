import { beforeEach, describe, expect, test, vi } from "vitest";
import { SIMULATION_CALL_TOKEN_AUDIENCE } from "@/lib/constants/simulations";
import {
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { SimulationCallTokenPurpose } from "@/lib/enums/simulations";
import {
  AssessmentKindMismatchError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { verifyHmacToken } from "@/lib/helpers/common/hmac-token";
import { simulationCallTokenPayloadSchema } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import { mintSimulationPreflightAccess } from "@/server/services/simulations/mint-simulation-preflight-access";

const { findAssessmentForCandidateMock, TEST_ENV } = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
  TEST_ENV: {
    NEXT_PUBLIC_API_URL: "https://api.kismet.test",
    BETTER_AUTH_SECRET: "test-better-auth-secret",
  },
}));

vi.mock("@/env", () => ({ env: TEST_ENV }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_simulation";

// The lookup is mocked, so the service never touches the database itself.
const DATABASE = {} as DbOrTransaction;

const READY_SIMULATION = {
  id: ASSESSMENT_ID,
  status: AssessmentStatus.Ready,
  kind: AssessmentKind.Simulation,
  environment: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function mintProbe() {
  return mintSimulationPreflightAccess({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    database: DATABASE,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mintSimulationPreflightAccess", () => {
  beforeEach(() => {
    findAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue(READY_SIMULATION);
  });

  test("mints a probe token that names no conversation", async () => {
    const access = await mintProbe();

    expect(access).toEqual({
      conversationId: null,
      wsUrl: "wss://api.kismet.test/api/simulations/call",
      token: expect.any(String),
    });
    await expect(
      verifyHmacToken({
        token: access.token,
        accessSecret: TEST_ENV.BETTER_AUTH_SECRET,
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toMatchObject({
      aud: SIMULATION_CALL_TOKEN_AUDIENCE,
      purpose: SimulationCallTokenPurpose.Probe,
      conversationId: null,
      userId: USER_ID,
    });
    expect(findAssessmentForCandidateMock).toHaveBeenCalledWith({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
      database: DATABASE,
    });
  });

  test("a token signed with another secret does not verify", async () => {
    const access = await mintProbe();

    await expect(
      verifyHmacToken({
        token: access.token,
        accessSecret: "some-other-secret",
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toBeNull();
  });

  test("an assessment the user does not own reads as not found", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(null);

    await expect(mintProbe()).rejects.toBeInstanceOf(AssessmentNotFoundError);
  });

  test("a coding assessment has no call to probe", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...READY_SIMULATION,
      kind: AssessmentKind.Code,
      environment: AssessmentEnvironment.Local,
    });

    await expect(mintProbe()).rejects.toBeInstanceOf(
      AssessmentKindMismatchError,
    );
  });
});
