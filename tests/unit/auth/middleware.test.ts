import { describe, expect, test } from "vitest";
import { NextRequest } from "next/server";
import { REQUEST_PATHNAME_HEADER } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import { middleware } from "@/middleware";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DEV_SESSION_COOKIE = "better-auth.session_token=abc.def";

// Next carries headers overridden for the downstream request on the response,
// each under this prefix.
const OVERRIDDEN_PATHNAME_HEADER = `x-middleware-request-${REQUEST_PATHNAME_HEADER}`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRequest(
  pathname: string,
  cookie?: string,
  extraHeaders: Record<string, string> = {},
): NextRequest {
  return new NextRequest(`http://localhost:3000${pathname}`, {
    headers: cookie ? { cookie, ...extraHeaders } : extraHeaders,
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
      `http://localhost:3000${AppRoute.Login}?callbackURL=%2Fdashboard`,
    );
  });

  test("a protected route passes through with a dev session cookie", () => {
    const response = middleware(
      buildRequest(AppRoute.Dashboard, DEV_SESSION_COOKIE),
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

  test("a workspace route without a session redirects to login with its path", () => {
    const response = middleware(
      buildRequest(`${AppRoute.OrgRoot}/acme/members`),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}?callbackURL=%2Forg%2Facme%2Fmembers`,
    );
  });

  // /welcome is the default callback, so it rides back as a bare /login.
  test("the welcome picker without a session redirects to a bare login", () => {
    const response = middleware(buildRequest(AppRoute.Welcome));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}`,
    );
  });

  // The picker's gate rebuilds its callback from the forwarded pathname.
  test("a signed-in welcome request forwards its pathname", () => {
    const response = middleware(
      buildRequest(AppRoute.Welcome, DEV_SESSION_COOKIE),
    );

    expect(response.headers.get(OVERRIDDEN_PATHNAME_HEADER)).toBe(
      AppRoute.Welcome,
    );
  });

  // PROTECTED_ROUTES holds prefixes, so nested routes must be gated too.
  test("a nested route under a protected prefix is gated", () => {
    const response = middleware(buildRequest(`${AppRoute.Dashboard}/settings`));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}?callbackURL=%2Fdashboard%2Fsettings`,
    );
  });

  // A callback path never carries a query, so it survives nesting in errorCallbackURL.
  test("a redirect carries only the pathname, not the query string", () => {
    const response = middleware(buildRequest(`${AppRoute.Assessments}?tab=x`));

    expect(response.headers.get("location")).toBe(
      `http://localhost:3000${AppRoute.Login}?callbackURL=%2Fdashboard%2Fassessments`,
    );
  });

  test("a signed-in request forwards its pathname to the downstream request", () => {
    const response = middleware(
      buildRequest(`${AppRoute.Assessments}?tab=x`, DEV_SESSION_COOKIE),
    );

    expect(response.headers.get(OVERRIDDEN_PATHNAME_HEADER)).toBe(
      AppRoute.Assessments,
    );
  });

  test("a client-sent pathname header is overwritten", () => {
    const response = middleware(
      buildRequest(AppRoute.Assessments, DEV_SESSION_COOKIE, {
        [REQUEST_PATHNAME_HEADER]: "/evil",
      }),
    );

    expect(response.headers.get(OVERRIDDEN_PATHNAME_HEADER)).toBe(
      AppRoute.Assessments,
    );
  });
});
