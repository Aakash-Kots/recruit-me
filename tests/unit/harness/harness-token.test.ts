import { describe, expect, test, vi } from "vitest";
import { HarnessTokenPurpose } from "@/lib/enums/harness";
import { verifyHmacToken } from "@/lib/helpers/common/hmac-token";
import {
  harnessPushTokenPayloadSchema,
  harnessSetupTokenPayloadSchema,
} from "@/lib/schemas";

vi.mock("@/env", () => ({
  env: { WORKBENCH_DAEMON_SECRET: "workbench-root-secret" },
}));
// `helpers.ts` imports the db client for default parameters the token path never
// uses; a bare stub keeps this a unit test of the signing, not the database.
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { mintHarnessTokens } = await import(
  "@/server/services/harness/mint-harness-tokens"
);
const { mintHarnessRepoToken } = await import(
  "@/server/services/harness/mint-harness-repo-token"
);
const { deriveAssessmentPushSecret } = await import(
  "@/server/services/workbench/helpers"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const PUSH_SECRET = deriveAssessmentPushSecret(ASSESSMENT_ID);
const REPO_TOKEN_TTL_MS = 60 * 60 * 1000;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mintHarnessTokens", () => {
  test("a freshly minted push token verifies to its claims", async () => {
    const { pushToken } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });

    expect(
      await verifyHmacToken({
        token: pushToken,
        accessSecret: PUSH_SECRET,
        schema: harnessPushTokenPayloadSchema,
      }),
    ).toMatchObject({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Push,
    });
  });

  test("a push token past its expiry does not verify", async () => {
    const { pushToken, pushExpiresAt } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });

    vi.useFakeTimers();
    vi.setSystemTime(pushExpiresAt + 1);
    const payload = await verifyHmacToken({
      token: pushToken,
      accessSecret: PUSH_SECRET,
      schema: harnessPushTokenPayloadSchema,
    });
    vi.useRealTimers();

    expect(payload).toBeNull();
  });

  // The signature covers the payload, so a rewritten assessment id cannot survive.
  test("a token whose payload was edited does not verify", async () => {
    const { pushToken } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });
    const [version, payload, signature] = pushToken.split(".");
    const forged = [version, `${payload}x`, signature].join(".");

    expect(
      await verifyHmacToken({
        token: forged,
        accessSecret: PUSH_SECRET,
        schema: harnessPushTokenPayloadSchema,
      }),
    ).toBeNull();
  });

  test("a token verified under another assessment's secret does not verify", async () => {
    const { pushToken } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });

    expect(
      await verifyHmacToken({
        token: pushToken,
        accessSecret: deriveAssessmentPushSecret("asm_2"),
        schema: harnessPushTokenPayloadSchema,
      }),
    ).toBeNull();
  });

  test("a token whose version was changed does not verify", async () => {
    const { pushToken } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });
    const [, payload, signature] = pushToken.split(".");
    const forged = ["v2", payload, signature].join(".");

    expect(
      await verifyHmacToken({
        token: forged,
        accessSecret: PUSH_SECRET,
        schema: harnessPushTokenPayloadSchema,
      }),
    ).toBeNull();
  });

  // Two purposes, two schemas: a setup token can never satisfy the push verifier,
  // and a push token can never satisfy the setup verifier.
  test("a setup token is rejected by the push verifier and vice versa", async () => {
    const { pushToken, setupToken } = await mintHarnessTokens({
      assessmentId: ASSESSMENT_ID,
    });

    expect(
      await verifyHmacToken({
        token: setupToken,
        accessSecret: PUSH_SECRET,
        schema: harnessPushTokenPayloadSchema,
      }),
    ).toBeNull();
    expect(
      await verifyHmacToken({
        token: pushToken,
        accessSecret: PUSH_SECRET,
        schema: harnessSetupTokenPayloadSchema,
      }),
    ).toBeNull();
  });
});

describe("mintHarnessRepoToken", () => {
  // The committed file's token rides the push verifier, tagged so the hooks route
  // can tell the committed channel from a candidate-minted push token.
  test("a repo token verifies under the push schema with the repo purpose", async () => {
    const expiresAt = Date.now() + REPO_TOKEN_TTL_MS;
    const repoToken = await mintHarnessRepoToken({
      assessmentId: ASSESSMENT_ID,
      expiresAt,
    });

    expect(
      await verifyHmacToken({
        token: repoToken,
        accessSecret: PUSH_SECRET,
        schema: harnessPushTokenPayloadSchema,
      }),
    ).toEqual({
      assessmentId: ASSESSMENT_ID,
      purpose: HarnessTokenPurpose.Repo,
      expiresAt,
    });
  });

  test("a repo token is rejected by the setup verifier", async () => {
    const repoToken = await mintHarnessRepoToken({
      assessmentId: ASSESSMENT_ID,
      expiresAt: Date.now() + REPO_TOKEN_TTL_MS,
    });

    expect(
      await verifyHmacToken({
        token: repoToken,
        accessSecret: PUSH_SECRET,
        schema: harnessSetupTokenPayloadSchema,
      }),
    ).toBeNull();
  });
});
