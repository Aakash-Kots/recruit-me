import { Hono } from "hono";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { WorkspaceMcpScope } from "@/lib/enums/workspace-mcp";
import { WorkspaceMcpGrantRevokedError } from "@/lib/errors/workspace-mcp";
import type { WorkspaceMcpActor } from "@/lib/types/workspace-mcp";
import {
  type WorkspaceMcpAuthEnv,
  workspaceMcpAuthMiddleware,
} from "../../../server/middleware/workspace-mcp-auth";

const { resolveGrantMock } = vi.hoisted(() => ({ resolveGrantMock: vi.fn() }));

vi.mock("@/env", () => ({
  env: {
    BETTER_AUTH_URL: "https://app.test",
    NEXT_PUBLIC_API_URL: "https://api.test",
  },
}));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/workspace-mcp/resolve-workspace-mcp-grant", () => ({
  resolveWorkspaceMcpGrant: resolveGrantMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignTokenInput = {
  audience?: string;
  scope?: string;
  expiresAt?: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KEY_ID = "workspace-mcp-auth-test-key";

const ISSUER = "https://app.test/api/auth";

const JWKS_URL = "https://app.test/api/auth/jwks";

const RESOURCE = "https://api.test/mcp";

const ACTOR: WorkspaceMcpActor = {
  userId: "user_1",
  organizationId: "org_1",
  organizationSlug: "acme",
  clientId: "client_1",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

let privateKey: CryptoKey;

async function signToken({
  audience = RESOURCE,
  scope = `${WorkspaceMcpScope.Read} offline_access`,
  expiresAt = Math.floor(Date.now() / 1000) + 900,
}: SignTokenInput = {}): Promise<string> {
  return new SignJWT({ scope, azp: ACTOR.clientId, org: ACTOR.organizationId })
    .setProtectedHeader({ alg: "ES256", kid: KEY_ID })
    .setSubject(ACTOR.userId)
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt(expiresAt - 900)
    .setExpirationTime(expiresAt)
    .sign(privateKey);
}

function buildApp(): Hono<WorkspaceMcpAuthEnv> {
  return new Hono<WorkspaceMcpAuthEnv>().post(
    "/mcp",
    workspaceMcpAuthMiddleware,
    (c) => c.json({ data: c.get("workspaceMcpActor") }),
  );
}

async function post(token: string | null): Promise<Response> {
  return buildApp().request("/mcp", {
    method: "POST",
    headers: token === null ? {} : { Authorization: `Bearer ${token}` },
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeAll(async () => {
  const keyPair = await generateKeyPair("ES256");
  privateKey = keyPair.privateKey;
  const publicJwk = { ...(await exportJWK(keyPair.publicKey)), kid: KEY_ID, alg: "ES256" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request) =>
      String(url) === JWKS_URL
        ? Response.json({ keys: [publicJwk] })
        : new Response(null, { status: 404 }),
    ),
  );
});

beforeEach(() => {
  resolveGrantMock.mockReset().mockResolvedValue(ACTOR);
});

describe("workspaceMcpAuthMiddleware", () => {
  test("challenges a tokenless request without an error code, pointing at the metadata", async () => {
    const response = await post(null);

    expect(response.status).toBe(401);
    const challenge = response.headers.get("WWW-Authenticate");
    expect(challenge).toContain(
      'resource_metadata="https://api.test/.well-known/oauth-protected-resource/mcp"',
    );
    expect(challenge).not.toContain("error=");
  });

  test("refuses a token that is not a key-identified JWS as invalid", async () => {
    const response = await post("opaque-refresh-token");

    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  test("refuses a token minted for another resource", async () => {
    const response = await post(await signToken({ audience: "https://elsewhere.test/mcp" }));

    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  test("refuses an expired token", async () => {
    const response = await post(
      await signToken({ expiresAt: Math.floor(Date.now() / 1000) - 60 }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  test("answers a token without the read scope with 403 insufficient_scope", async () => {
    const response = await post(await signToken({ scope: "openid" }));

    expect(response.status).toBe(403);
    expect(response.headers.get("WWW-Authenticate")).toContain(
      'error="insufficient_scope"',
    );
  });

  test("refuses a valid token whose membership or consent has since been revoked", async () => {
    resolveGrantMock.mockRejectedValue(new WorkspaceMcpGrantRevokedError());

    const response = await post(await signToken());

    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  test("passes a valid token through with the member, workspace and client it acts for", async () => {
    const response = await post(await signToken());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: ACTOR });
    expect(resolveGrantMock).toHaveBeenCalledWith({
      userId: ACTOR.userId,
      organizationId: ACTOR.organizationId,
      clientId: ACTOR.clientId,
    });
  });
});
