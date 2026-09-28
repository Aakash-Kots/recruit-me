import { describe, expect, test, vi } from "vitest";
import { workspaceMcpRoutes } from "../../../server/routes/workspace-mcp";

vi.mock("@/env", () => ({
  env: {
    BETTER_AUTH_URL: "https://app.test",
    NEXT_PUBLIC_API_URL: "https://api.test",
  },
}));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("../../../server/services/workspace-mcp/build-workspace-mcp-server", () => ({
  buildWorkspaceMcpServer: vi.fn(),
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXPECTED_METADATA = {
  resource: "https://api.test/mcp",
  authorization_servers: ["https://app.test/api/auth"],
  scopes_supported: expect.arrayContaining(["workspace:read"]),
  bearer_methods_supported: ["header"],
  resource_name: "recruit-me",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("workspaceMcpRoutes", () => {
  test.each([
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-protected-resource",
  ])("serves the protected resource metadata at %s", async (path) => {
    const response = await workspaceMcpRoutes.request(path);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(EXPECTED_METADATA);
  });

  test("challenges a tokenless MCP request", async () => {
    const response = await workspaceMcpRoutes.request("/mcp", { method: "POST" });

    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("resource_metadata=");
  });
});
