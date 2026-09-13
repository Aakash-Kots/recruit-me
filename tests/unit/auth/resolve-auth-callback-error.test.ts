import { describe, expect, test } from "vitest";
import { MAGIC_LINK_CALLBACK_ERROR_MESSAGES } from "@/lib/constants/auth";
import { AuthTerminalMode, MagicLinkCallbackError } from "@/lib/enums/auth";
import { resolveAuthCallbackError } from "@/lib/helpers/auth/resolve-auth-callback-error";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAuthCallbackError", () => {
  test.each(Object.values(MagicLinkCallbackError))(
    "resolves %s to its message and the sign-in-link resume mode",
    (code) => {
      expect(
        resolveAuthCallbackError({
          rawErrorCode: code,
          routeMode: AuthTerminalMode.SignUp,
        }),
      ).toEqual({
        message: MAGIC_LINK_CALLBACK_ERROR_MESSAGES[code],
        resumeMode: AuthTerminalMode.SignInLink,
      });
    },
  );

  test("resolves an OAuth callback code to its message and the route's own mode", () => {
    expect(
      resolveAuthCallbackError({
        rawErrorCode: "access_denied",
        routeMode: AuthTerminalMode.SignIn,
      }),
    ).toEqual({
      message: resolveOAuthErrorMessage("access_denied"),
      resumeMode: AuthTerminalMode.SignIn,
    });
  });

  test("falls back to the OAuth fallback message for an unrecognized code", () => {
    expect(
      resolveAuthCallbackError({
        rawErrorCode: "something_unexpected",
        routeMode: AuthTerminalMode.SignUp,
      }),
    ).toEqual({
      message: resolveOAuthErrorMessage("something_unexpected"),
      resumeMode: AuthTerminalMode.SignUp,
    });
  });

  test("returns null when there is no error code", () => {
    expect(
      resolveAuthCallbackError({
        rawErrorCode: undefined,
        routeMode: AuthTerminalMode.SignIn,
      }),
    ).toBeNull();
  });
});
