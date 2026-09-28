import { describe, expect, test } from "vitest";
import { AppRoute } from "@/lib/enums/routes";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import {
  buildOAuthResumePath,
  readOAuthResumeQuery,
} from "@/lib/helpers/workspace-mcp/oauth-resume-path";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AUTHORIZE_QUERY = {
  response_type: "code",
  client_id: "Abc123xyz",
  redirect_uri: "http://localhost:53124/callback",
  scope: "workspace:read offline_access",
  state: "st/+=ate",
  code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  code_challenge_method: "S256",
  resource: "http://localhost:4000/mcp",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function signed(extra: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    ...AUTHORIZE_QUERY,
    ...extra,
    exp: "1790000000",
    sig: "c2lnbmF0dXJl",
  });
}

function replay(query: URLSearchParams): URLSearchParams | null {
  const path = buildOAuthResumePath(query);
  return readOAuthResumeQuery(path.slice(`${AppRoute.OAuthResume}/`.length));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("OAuth resume path", () => {
  test("replays the authorize query without the provider's signature", () => {
    expect(Object.fromEntries(replay(signed()) ?? [])).toEqual(AUTHORIZE_QUERY);
  });

  test("survives the login page's callback path check unchanged", () => {
    const path = buildOAuthResumePath(signed());

    expect(path.startsWith(`${AppRoute.OAuthResume}/`)).toBe(true);
    expect(resolveSafeCallbackPath(path)).toBe(path);
  });

  test("drops the login prompt that signing in has satisfied", () => {
    expect(replay(signed({ prompt: "login" }))?.has("prompt")).toBe(false);
    expect(replay(signed({ prompt: "login consent" }))?.get("prompt")).toBe(
      "consent",
    );
  });

  test("refuses a payload that carries no authorize request", () => {
    expect(readOAuthResumeQuery("")).toBeNull();
    expect(readOAuthResumeQuery("bm90LWEtcXVlcnk")).toBeNull();
  });
});
