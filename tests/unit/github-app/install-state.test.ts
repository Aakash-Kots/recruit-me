import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/env", () => ({ env: { BETTER_AUTH_SECRET: "install-state-secret" } }));

const { signGithubInstallState, verifyGithubInstallState } = await import(
  "@/server/github/install-state"
);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

afterEach(() => {
  vi.useRealTimers();
});

describe("signGithubInstallState", () => {
  test("a signed state round-trips to the workspace and actor it bound", () => {
    const { state, nonce } = signGithubInstallState({
      organizationId: "org_1",
      userId: "user_1",
    });

    const verified = verifyGithubInstallState(state);

    expect(verified).not.toBeNull();
    expect(verified?.organizationId).toBe("org_1");
    expect(verified?.userId).toBe("user_1");
    expect(verified?.nonce).toBe(nonce);
  });

  test("two states signed back to back carry different nonces", () => {
    const first = signGithubInstallState({ organizationId: "o", userId: "u" });
    const second = signGithubInstallState({ organizationId: "o", userId: "u" });

    expect(first.nonce).not.toBe(second.nonce);
  });
});

describe("verifyGithubInstallState", () => {
  test("a payload edited to name another workspace is rejected", () => {
    const { state } = signGithubInstallState({
      organizationId: "org_victim",
      userId: "user_1",
    });
    const [, signature] = state.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        version: 1,
        organizationId: "org_attacker",
        userId: "user_1",
        nonce: "n",
        expiresAt: Date.now() + 60_000,
      }),
    ).toString("base64url");

    expect(verifyGithubInstallState(`${forged}.${signature}`)).toBeNull();
  });

  test("a signature edited by one character is rejected", () => {
    const { state } = signGithubInstallState({
      organizationId: "o",
      userId: "u",
    });
    const [payload, signature = ""] = state.split(".");
    const flipped = `${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`;

    expect(verifyGithubInstallState(`${payload}.${flipped}`)).toBeNull();
  });

  // timingSafeEqual throws rather than returning false on a length mismatch,
  // and a truncated signature is the shape a prober sends first.
  test("a truncated signature is rejected rather than throwing", () => {
    const { state } = signGithubInstallState({
      organizationId: "o",
      userId: "u",
    });
    const [payload] = state.split(".");

    expect(verifyGithubInstallState(`${payload}.abc`)).toBeNull();
  });

  test("a state with no signature at all is rejected", () => {
    expect(verifyGithubInstallState("no-dot-here")).toBeNull();
  });

  test("a state older than its TTL is rejected", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const { state } = signGithubInstallState({
      organizationId: "o",
      userId: "u",
    });

    vi.setSystemTime(new Date("2026-01-01T00:11:00Z"));

    expect(verifyGithubInstallState(state)).toBeNull();
  });

  test("a payload from an older state version is rejected", () => {
    const payload = Buffer.from(
      JSON.stringify({
        version: 0,
        organizationId: "o",
        userId: "u",
        nonce: "n",
        expiresAt: Date.now() + 60_000,
      }),
    ).toString("base64url");
    // Signed with the real key, so only the version can be what rejects it.
    const { state } = signGithubInstallState({
      organizationId: "o",
      userId: "u",
    });
    const [, signature] = state.split(".");

    expect(verifyGithubInstallState(`${payload}.${signature}`)).toBeNull();
  });
});
