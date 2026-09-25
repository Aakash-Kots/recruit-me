import { describe, expect, test, vi } from "vitest";
import { CopilotThreadAccess } from "@/lib/enums/copilot";
import {
  mintCopilotAccessToken,
  verifyCopilotAccessToken,
} from "@/lib/helpers/copilot/copilot-access-token";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCESS_SECRET = "copilot-test-secret";

const MINT_INPUT = {
  threadId: "thread_1",
  organizationId: "org_1",
  userId: "usr_1",
  access: CopilotThreadAccess.Reader,
  accessSecret: ACCESS_SECRET,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

// Signs exactly like the real minter but with a caller-chosen prefix and payload, so
// a test can prove a correctly signed token is still refused on its claims alone.
async function signToken(version: string, payload: unknown): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(ACCESS_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${version}.${encodedPayload}`),
  );
  return `${version}.${encodedPayload}.${toBase64Url(new Uint8Array(signature))}`;
}

function validClaims(): Record<string, unknown> {
  return {
    aud: "copilot",
    threadId: "thread_1",
    organizationId: "org_1",
    userId: "usr_1",
    access: CopilotThreadAccess.Author,
    expiresAt: Date.now() + 60_000,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("copilotAccessToken", () => {
  test("a freshly minted token verifies to the claims it was minted with", async () => {
    const { token } = await mintCopilotAccessToken(MINT_INPUT);

    expect(token.startsWith("copilot-v1.")).toBe(true);
    expect(
      await verifyCopilotAccessToken({ token, accessSecret: ACCESS_SECRET }),
    ).toMatchObject({
      aud: "copilot",
      threadId: "thread_1",
      organizationId: "org_1",
      userId: "usr_1",
      access: CopilotThreadAccess.Reader,
    });
  });

  test("a hand-signed token with valid claims verifies", async () => {
    const token = await signToken("copilot-v1", validClaims());

    expect(
      await verifyCopilotAccessToken({ token, accessSecret: ACCESS_SECRET }),
    ).not.toBeNull();
  });

  // Other sockets mint `v1.` tokens with the same HMAC scheme; the prefix alone
  // keeps one of those from ever being read as a copilot token.
  test("a correctly signed token with another socket's prefix does not verify", async () => {
    const token = await signToken("v1", validClaims());

    expect(
      await verifyCopilotAccessToken({ token, accessSecret: ACCESS_SECRET }),
    ).toBeNull();
  });

  test("a correctly signed token for another audience does not verify", async () => {
    const token = await signToken("copilot-v1", {
      ...validClaims(),
      aud: "workbench",
    });

    expect(
      await verifyCopilotAccessToken({ token, accessSecret: ACCESS_SECRET }),
    ).toBeNull();
  });

  test("a token whose payload was edited does not verify", async () => {
    const { token } = await mintCopilotAccessToken(MINT_INPUT);
    const [version, payload, signature] = token.split(".");
    const forged = [version, `${payload}x`, signature].join(".");

    expect(
      await verifyCopilotAccessToken({ token: forged, accessSecret: ACCESS_SECRET }),
    ).toBeNull();
  });

  test("a token signed with another secret does not verify", async () => {
    const { token } = await mintCopilotAccessToken(MINT_INPUT);

    expect(
      await verifyCopilotAccessToken({ token, accessSecret: "another-secret" }),
    ).toBeNull();
  });

  test("a token past its expiry does not verify", async () => {
    const { token, expiresAt } = await mintCopilotAccessToken(MINT_INPUT);

    vi.useFakeTimers();
    vi.setSystemTime(expiresAt + 1);
    const claims = await verifyCopilotAccessToken({
      token,
      accessSecret: ACCESS_SECRET,
    });
    vi.useRealTimers();

    expect(claims).toBeNull();
  });

  test("malformed tokens are rejected rather than thrown on", async () => {
    for (const token of ["", "not-a-token", "copilot-v1.only-two", "copilot-v1.!.!"]) {
      expect(
        await verifyCopilotAccessToken({ token, accessSecret: ACCESS_SECRET }),
      ).toBeNull();
    }
  });
});
