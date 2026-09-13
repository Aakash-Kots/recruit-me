import { afterAll, describe, expect, test, vi } from "vitest";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { auth } from "@/server/auth-config";

// Better Auth reads its base URL from the process, not from the typed env.
vi.hoisted(() => {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
});

vi.mock("@/env", () => ({
  env: {
    FRONTEND_URL: "http://localhost:3000",
    GITHUB_CLIENT_ID: "github-client-id",
    GITHUB_CLIENT_SECRET: "github-client-secret",
  },
}));

vi.mock("@/server/db/client", () => ({ db: {} }));

vi.mock("@/server/auth-hooks", () => ({ authDatabaseHooks: {} }));

vi.mock("@/server/services/auth/send-magic-link", () => ({
  sendMagicLink: vi.fn(),
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AUTH_BASE_URL = "http://localhost:3000/api/auth";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors the plugin: issuance writes the value as a search param, and verify
// reads it back and decodes it once more before its origin check.
function readErrorCallbackAsVerifyChecksIt(errorCallbackURL: string): string {
  const verifyUrl = new URL(`${AUTH_BASE_URL}/magic-link/verify`);
  verifyUrl.searchParams.set("errorCallbackURL", errorCallbackURL);
  const received =
    new URL(verifyUrl.toString()).searchParams.get("errorCallbackURL") ?? "";
  return decodeURIComponent(received);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("auth config", () => {
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  test("the public magic-link issuing route is closed while the server API keeps it", async () => {
    // Every unknown route also answers 404, so the endpoint must still be registered.
    expect(auth.api.signInMagicLink.path).toBe("/sign-in/magic-link");

    const response = await auth.handler(
      new Request(`${AUTH_BASE_URL}/sign-in/magic-link`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email: "a@b.co" }),
      }),
    );

    expect(response.status).toBe(404);
  });

  test("the magic-link verify route stays open", async () => {
    const response = await auth.handler(
      new Request(`${AUTH_BASE_URL}/magic-link/verify`),
    );

    // No token fails validation; a disabled path would answer 404 before that.
    expect(response.status).not.toBe(404);
  });

  test("a nested callback path survives Better Auth's errorCallbackURL check", async () => {
    const context = await auth.$context;
    const errorCallbackURL = buildAuthRouteHref({
      route: AppRoute.Login,
      callbackPath:
        "/dashboard/assessments/3f2b8c1e-9d4a-4e7b-8a6f-2c1d5e9b7a40",
    });

    expect(
      context.isTrustedOrigin(
        readErrorCallbackAsVerifyChecksIt(errorCallbackURL),
        { allowRelativePaths: true },
      ),
    ).toBe(true);
  });

  test("a nested callback carrying its own query fails that check", async () => {
    const context = await auth.$context;
    const errorCallbackURL = buildAuthRouteHref({
      route: AppRoute.Login,
      callbackPath: "/dashboard?tab=x",
    });

    expect(
      context.isTrustedOrigin(
        readErrorCallbackAsVerifyChecksIt(errorCallbackURL),
        { allowRelativePaths: true },
      ),
    ).toBe(false);
  });
});
