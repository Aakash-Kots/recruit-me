import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { requestLoginSignInLink } from "@/app/(auth)/actions";
import { SignInLinkRequestOutcome } from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";
import {
  SignInLinkAccountNotFoundError,
  SignInLinkRateLimitError,
} from "@/lib/errors/auth";

const { requestSignInLinkMock } = vi.hoisted(() => ({
  requestSignInLinkMock: vi.fn(),
}));

vi.mock("@/server/services/auth/request-sign-in-link", () => ({
  requestSignInLink: requestSignInLinkMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VALID_INPUT = {
  email: "ada@example.com",
  callbackPath: AppRoute.Dashboard,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("requestLoginSignInLink", () => {
  beforeEach(() => {
    requestSignInLinkMock.mockReset().mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("an invalid email is a validation error and requests nothing", async () => {
    const result = await requestLoginSignInLink({
      ...VALID_INPUT,
      email: "not-an-email",
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(requestSignInLinkMock).not.toHaveBeenCalled();
  });

  test("surrounding spaces are trimmed before validation", async () => {
    const result = await requestLoginSignInLink({
      ...VALID_INPUT,
      email: "  ada@example.com  ",
    });

    expect(result).toEqual({ ok: true, data: SignInLinkRequestOutcome.Sent });
    expect(requestSignInLinkMock).toHaveBeenCalledWith(VALID_INPUT);
  });

  test("a sent link answers sent", async () => {
    const result = await requestLoginSignInLink(VALID_INPUT);

    expect(result).toEqual({ ok: true, data: SignInLinkRequestOutcome.Sent });
  });

  test("an unknown email answers account-not-found, not a failure", async () => {
    requestSignInLinkMock.mockRejectedValue(
      new SignInLinkAccountNotFoundError(),
    );

    const result = await requestLoginSignInLink(VALID_INPUT);

    expect(result).toEqual({
      ok: true,
      data: SignInLinkRequestOutcome.AccountNotFound,
    });
  });

  test("a rate limit fails with its own code", async () => {
    const rateLimit = new SignInLinkRateLimitError();
    requestSignInLinkMock.mockRejectedValue(rateLimit);

    const result = await requestLoginSignInLink(VALID_INPUT);

    expect(result).toEqual({
      ok: false,
      error: { code: rateLimit.code, message: rateLimit.message },
    });
  });

  test("an unexpected failure answers unavailable without leaking the email or message", async () => {
    const rawMessage = "select * from user where email = 'ada@example.com'";
    requestSignInLinkMock.mockRejectedValue(new Error(rawMessage));

    const result = await requestLoginSignInLink(VALID_INPUT);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "SIGN_IN_LINK_UNAVAILABLE" },
    });
    const exposed = JSON.stringify([
      result,
      vi.mocked(console.error).mock.calls,
    ]);
    expect(console.error).toHaveBeenCalled();
    expect(exposed).not.toContain("ada@example.com");
    expect(exposed).not.toContain(rawMessage);
  });
});
