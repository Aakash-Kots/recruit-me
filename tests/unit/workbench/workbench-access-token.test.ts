import { describe, expect, test, vi } from "vitest";
import {
  mintWorkbenchAccessToken,
  verifyWorkbenchAccessToken,
} from "@/lib/helpers/workbench/workbench-access-token";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCESS_SECRET = "derived-secret-for-sbx_1";

const MINT_INPUT = {
  assessmentId: "asm_1",
  sandboxId: "sbx_1",
  userId: "usr_1",
  accessSecret: ACCESS_SECRET,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("workbenchAccessToken", () => {
  test("a freshly minted token verifies to the claims it was minted with", async () => {
    const { token } = await mintWorkbenchAccessToken(MINT_INPUT);

    expect(
      await verifyWorkbenchAccessToken({ token, accessSecret: ACCESS_SECRET }),
    ).toMatchObject({
      assessmentId: "asm_1",
      sandboxId: "sbx_1",
      userId: "usr_1",
    });
  });

  // The signature covers the payload, so a rewritten sandbox id cannot survive it.
  test("a token whose payload was edited does not verify", async () => {
    const { token } = await mintWorkbenchAccessToken(MINT_INPUT);
    const [version, payload, signature] = token.split(".");
    const forged = [version, `${payload}x`, signature].join(".");

    expect(
      await verifyWorkbenchAccessToken({ token: forged, accessSecret: ACCESS_SECRET }),
    ).toBeNull();
  });

  test("a token signed with another sandbox's secret does not verify", async () => {
    const { token } = await mintWorkbenchAccessToken(MINT_INPUT);

    expect(
      await verifyWorkbenchAccessToken({
        token,
        accessSecret: "derived-secret-for-sbx_2",
      }),
    ).toBeNull();
  });

  test("a token past its expiry does not verify", async () => {
    const { token, expiresAt } = await mintWorkbenchAccessToken(MINT_INPUT);

    vi.useFakeTimers();
    vi.setSystemTime(expiresAt + 1);

    const payload = await verifyWorkbenchAccessToken({
      token,
      accessSecret: ACCESS_SECRET,
    });

    vi.useRealTimers();
    expect(payload).toBeNull();
  });

  test("malformed tokens are rejected rather than thrown on", async () => {
    for (const token of ["", "not-a-token", "v1.only-two", "v2.a.b"]) {
      expect(
        await verifyWorkbenchAccessToken({ token, accessSecret: ACCESS_SECRET }),
      ).toBeNull();
    }
  });
});
