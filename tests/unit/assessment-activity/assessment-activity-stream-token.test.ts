import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE } from "@/lib/constants/assessment-activity";
import { SIMULATION_CALL_TOKEN_AUDIENCE } from "@/lib/constants/simulations";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { SimulationCallTokenPurpose } from "@/lib/enums/simulations";
import { AssessmentActivityStreamUnavailableError } from "@/lib/errors/assessment-activity";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import { mintAssessmentActivityStreamAccess } from "@/server/services/assessment-activity/mint-activity-stream-access";
import { AssessmentActivityStreamAuthFailure } from "../../../server/lib/enums/assessment-activity";
import { authenticateActivityStream } from "../../../server/lib/helpers/assessment-activity/authenticate-activity-stream";

// /////////////////////////////////////////////
/* Mocks */
// /////////////////////////////////////////////

const { findAssessmentForCandidateMock, accessSecret } = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
  accessSecret: "test-secret-that-is-long-enough-for-hmac",
}));

vi.mock("@/env", () => ({
  env: {
    BETTER_AUTH_SECRET: accessSecret,
    NEXT_PUBLIC_API_URL: "https://api.test",
  },
}));
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "user_1";
const ASSESSMENT_ID = "asm_1";
const { Unauthorized, Forbidden } = AssessmentActivityStreamAuthFailure;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function mintToken(): Promise<string> {
  return mintAssessmentActivityStreamAccess({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
  }).then((access) => access.token);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assessment activity stream token", () => {
  beforeEach(() => {
    vi.useRealTimers();
    findAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue({ status: AssessmentStatus.InProgress });
  });

  test("a minted token opens the stream it names", async () => {
    const access = await mintAssessmentActivityStreamAccess({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
    });

    expect(access.streamUrl).toBe(
      `https://api.test/api/assessments/${ASSESSMENT_ID}/activity/stream`,
    );
    await expect(
      authenticateActivityStream({
        token: access.token,
        assessmentId: ASSESSMENT_ID,
      }),
    ).resolves.toEqual({
      ok: true,
      claims: {
        aud: ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE,
        assessmentId: ASSESSMENT_ID,
        userId: USER_ID,
        expiresAt: access.expiresAt,
      },
    });
  });

  test("minting refuses an assessment the candidate does not own", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(undefined);

    await expect(mintToken()).rejects.toBeInstanceOf(AssessmentNotFoundError);
  });

  test("minting refuses an attempt that is not in progress", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      status: AssessmentStatus.Submitted,
    });

    await expect(mintToken()).rejects.toBeInstanceOf(
      AssessmentActivityStreamUnavailableError,
    );
  });

  test("refuses an expired token", async () => {
    const token = await mintToken();
    vi.useFakeTimers({ now: Date.now() + 16 * 60 * 1000 });

    await expect(
      authenticateActivityStream({ token, assessmentId: ASSESSMENT_ID }),
    ).resolves.toEqual({ ok: false, failure: Unauthorized });
  });

  test("refuses a tampered token", async () => {
    const token = await mintToken();
    const [version, payload, signature] = token.split(".");
    const claims = JSON.parse(
      Buffer.from(payload ?? "", "base64url").toString(),
    );
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...claims, assessmentId: "asm_other" }),
    ).toString("base64url");

    await expect(
      authenticateActivityStream({
        token: `${version}.${tamperedPayload}.${signature}`,
        assessmentId: "asm_other",
      }),
    ).resolves.toEqual({ ok: false, failure: Unauthorized });
  });

  test("refuses a simulation call token signed with the same secret", async () => {
    const token = await signHmacToken({
      payload: {
        aud: SIMULATION_CALL_TOKEN_AUDIENCE,
        purpose: SimulationCallTokenPurpose.Probe,
        conversationId: null,
        userId: USER_ID,
        expiresAt: Date.now() + 60_000,
      },
      accessSecret,
    });

    await expect(
      authenticateActivityStream({ token, assessmentId: ASSESSMENT_ID }),
    ).resolves.toEqual({ ok: false, failure: Unauthorized });
  });

  test("refuses a token for a different assessment than the path", async () => {
    const token = await mintToken();

    await expect(
      authenticateActivityStream({ token, assessmentId: "asm_other" }),
    ).resolves.toEqual({ ok: false, failure: Forbidden });
  });

  test("refuses a valid token once the attempt has been submitted", async () => {
    const token = await mintToken();
    findAssessmentForCandidateMock.mockResolvedValue({
      status: AssessmentStatus.Submitted,
    });

    await expect(
      authenticateActivityStream({ token, assessmentId: ASSESSMENT_ID }),
    ).resolves.toEqual({ ok: false, failure: Forbidden });
  });
});
