import { describe, expect, test } from "vitest";
import { NextRequest } from "next/server";
import { AppRoute } from "@/lib/enums/routes";
import { middleware } from "@/middleware";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRequest(pathname: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3000${pathname}`, {
    headers: cookie ? { cookie } : {},
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("middleware", () => {
  test("an unprotected route passes through without a session", () => {
    const response = middleware(buildRequest(AppRoute.Landing));

    expect(response.headers.get("location")).toBeNull();
  });

  test("a protected route without a session redirects to login", () => {
    const response = middleware(buildRequest(AppRoute.Dashboard));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}`,
    );
  });

  test("a protected route passes through with a dev session cookie", () => {
    const response = middleware(
      buildRequest(AppRoute.Dashboard, "better-auth.session_token=abc.def"),
    );

    expect(response.headers.get("location")).toBeNull();
  });

  // Production serves over https, where Better Auth prefixes the cookie name.
  test("a protected route passes through with a __Secure- prefixed cookie", () => {
    const response = middleware(
      buildRequest(
        AppRoute.Dashboard,
        "__Secure-better-auth.session_token=abc.def",
      ),
    );

    expect(response.headers.get("location")).toBeNull();
  });

  // The hyphen separator is the variant a hand-written two-name check misses.
  test("a protected route passes through with the hyphen-separated cookie", () => {
    const response = middleware(
      buildRequest(AppRoute.Dashboard, "better-auth-session_token=abc.def"),
    );

    expect(response.headers.get("location")).toBeNull();
  });

  test("a workspace route without a session redirects to login", () => {
    const response = middleware(buildRequest(`${AppRoute.OrgRoot}/acme/members`));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}`,
    );
  });

  // PROTECTED_ROUTES holds prefixes, so nested routes must be gated too.
  test("a nested route under a protected prefix is gated", () => {
    const response = middleware(buildRequest(`${AppRoute.Dashboard}/settings`));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}`,
    );
  });
});
