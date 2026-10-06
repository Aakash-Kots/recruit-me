import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { RateLimiterRes } from "rate-limiter-flexible";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import {
  WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS,
  WORKSPACE_MCP_TOOL_DESCRIPTIONS,
  WORKSPACE_MCP_TOOL_RESULT_MAX_CHARS,
  WORKSPACE_MCP_UNTRUSTED_CONTENT_NOTICE,
  WORKSPACE_MCP_UNTRUSTED_DATA_PREAMBLE,
  WORKSPACE_MCP_USER_RATE_LIMIT,
} from "@/lib/constants/workspace-mcp";
import { AssessmentDetailSection } from "@/lib/enums/assessments";
import { CopilotEntityKind, CopilotToolName } from "@/lib/enums/copilot";
import { WorkspaceMcpToolCallStatus } from "@/lib/enums/workspace-mcp";
import { NotFoundError } from "@/lib/errors/common";
import {
  buildOrgAssessmentSectionRoute,
  buildOrgCandidateRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { ToolDefinition } from "@/lib/types/ai";
import type { WorkspaceMcpActor } from "@/lib/types/workspace-mcp";
import { buildWorkspaceMcpServer } from "../../../server/services/workspace-mcp/build-workspace-mcp-server";

const { consumeMock, executeMock, recordMock } = vi.hoisted(() => ({
  consumeMock: vi.fn(),
  executeMock: vi.fn(),
  recordMock: vi.fn(),
}));

vi.mock("rate-limiter-flexible", () => ({
  RateLimiterRedis: class {
    consume = consumeMock;
  },
  RateLimiterMemory: class {},
  RateLimiterRes: class {
    msBeforeNext = 42_000;
  },
}));

vi.mock("@/env", () => ({ env: { FRONTEND_URL: "https://app.test" } }));
vi.mock("@/server/redis", () => ({ redis: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock(
  "@/server/services/workspace-mcp/record-workspace-mcp-tool-call",
  () => ({
    recordWorkspaceMcpToolCall: recordMock,
  }),
);

// Every copilot tool name, Propose ones included, so the test proves the MCP's own
// filter keeps them out rather than trusting the builders to omit them.
vi.mock("@/server/services/copilot/build-search-workspace-tool", () => ({
  buildSearchWorkspaceTool: () => fakeTool(CopilotToolName.SearchWorkspace),
}));
vi.mock("@/server/services/copilot/build-workspace-tools", () => ({
  buildWorkspaceTools: () =>
    Object.values(CopilotToolName)
      .filter((name) => name !== CopilotToolName.SearchWorkspace)
      .map(fakeTool),
}));
vi.mock("@/server/services/copilot/build-assessment-tools", () => ({
  buildAssessmentTools: () => [],
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParsedToolCall = {
  isError: boolean;
  body: Record<string, unknown>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACTOR: WorkspaceMcpActor = {
  userId: "user_1",
  organizationId: "org_1",
  organizationSlug: "acme",
  clientId: "client_1",
};

const FAKE_INPUT_SCHEMA = z.object({
  candidateProfileId: z.string().nullable(),
  assessmentId: z.string().nullable(),
  limit: z.number().int().nullable(),
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function fakeTool(name: CopilotToolName): ToolDefinition<CopilotToolName> {
  return {
    name,
    description: "copilot copy",
    inputSchema: FAKE_INPUT_SCHEMA,
    execute: (input) => executeMock(name, input),
  };
}

async function connectClient(): Promise<Client> {
  const server = buildWorkspaceMcpServer({ actor: ACTOR, now: new Date() });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-host", version: "1.0.0" });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return client;
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ParsedToolCall> {
  const client = await connectClient();
  const result = CallToolResultSchema.parse(
    await client.callTool({ name, arguments: args }),
  );
  const [first] = result.content;
  if (first?.type !== "text") throw new Error("expected a text result");
  return { isError: result.isError === true, body: JSON.parse(first.text) };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  consumeMock.mockReset().mockResolvedValue(undefined);
  executeMock.mockReset().mockResolvedValue({});
  recordMock.mockReset().mockResolvedValue(undefined);
});

describe("buildWorkspaceMcpServer", () => {
  test("lists exactly the MCP read tools, never a proposal or the retired graph read", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual(
      Object.keys(WORKSPACE_MCP_TOOL_DESCRIPTIONS).sort(),
    );
    expect(tools.map((tool) => tool.name)).not.toContain(
      CopilotToolName.CreateRole,
    );
    expect(tools.map((tool) => tool.name)).not.toContain(
      CopilotToolName.GetReasoningGraph,
    );
  });

  test("lists the session-record find and read tools", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        CopilotToolName.ListTurns,
        CopilotToolName.GetWindow,
        CopilotToolName.ListChanges,
      ]),
    );
  });

  test("lists MCP copy, with the untrusted-data preamble on every candidate-text tool", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();

    for (const tool of tools) {
      const name = tool.name as keyof typeof WORKSPACE_MCP_TOOL_DESCRIPTIONS;
      expect(tool.description).toBe(WORKSPACE_MCP_TOOL_DESCRIPTIONS[name]);
      expect(
        tool.description?.includes(WORKSPACE_MCP_UNTRUSTED_DATA_PREAMBLE),
      ).toBe(WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS.has(name));
      expect(tool.inputSchema.required).toEqual([]);
    }
  });

  test("fills omitted nullable arguments with null before the tool runs", async () => {
    await callTool(CopilotToolName.GetCandidate, {
      candidateProfileId: "cand_1",
    });

    expect(executeMock).toHaveBeenCalledWith(CopilotToolName.GetCandidate, {
      candidateProfileId: "cand_1",
      assessmentId: null,
      limit: null,
    });
  });

  test("returns invalid arguments as a tool error the model can correct", async () => {
    const { isError, body } = await callTool(CopilotToolName.GetCandidate, {
      limit: "ten",
    });

    expect(isError).toBe(true);
    expect(body.code).toBe("INVALID_ARGUMENTS");
    expect(executeMock).not.toHaveBeenCalled();
  });

  test("turns a domain error into isError with its code and message, and logs it", async () => {
    executeMock.mockRejectedValue(new NotFoundError("No such candidate"));

    const { isError, body } = await callTool(CopilotToolName.GetCandidate, {
      candidateProfileId: "cand_1",
    });

    expect(isError).toBe(true);
    expect(body).toEqual({ code: "NOT_FOUND", message: "No such candidate" });
    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: ACTOR,
        toolName: CopilotToolName.GetCandidate,
        subjectIds: ["cand_1"],
        status: WorkspaceMcpToolCallStatus.Error,
        errorCode: "NOT_FOUND",
      }),
    );
  });

  test("hides an unexpected failure behind a generic internal error", async () => {
    executeMock.mockRejectedValue(new Error("connection reset"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { isError, body } = await callTool(CopilotToolName.GetCandidate, {});

    expect(isError).toBe(true);
    expect(body.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("connection reset");
  });

  test("refuses an oversized result with a structured error instead of truncated JSON", async () => {
    executeMock.mockResolvedValue({
      blob: "x".repeat(WORKSPACE_MCP_TOOL_RESULT_MAX_CHARS),
    });

    const { isError, body } = await callTool(
      CopilotToolName.ListAssessments,
      {},
    );

    expect(isError).toBe(true);
    expect(body.code).toBe("WORKSPACE_MCP_RESULT_TOO_LARGE");
  });

  test("says the limit and the seconds until reset once a rate limit is spent", async () => {
    consumeMock.mockRejectedValue(new RateLimiterRes());

    const { isError, body } = await callTool(
      CopilotToolName.ListAssessments,
      {},
    );

    expect(isError).toBe(true);
    expect(body.code).toBe("WORKSPACE_MCP_RATE_LIMITED");
    expect(body.message).toContain(
      `${WORKSPACE_MCP_USER_RATE_LIMIT} tool calls`,
    );
    expect(body.message).toContain("42 seconds");
    expect(executeMock).not.toHaveBeenCalled();
    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: WorkspaceMcpToolCallStatus.RateLimited,
      }),
    );
  });

  test("attaches the evidence link and untrusted-content notice", async () => {
    executeMock.mockResolvedValue({
      prompts: [
        {
          key: "E:evt_1",
          prompt: {
            text: "add tests",
          },
        },
      ],
      nextCursor: null,
      totalCount: 1,
    });

    const { body } = await callTool(CopilotToolName.ListPrompts, {
      assessmentId: "asm_1",
    });

    expect(body.prompts).toEqual([
      { key: "E:evt_1", prompt: { text: "add tests" } },
    ]);
    expect(body.appUrl).toBe(
      `https://app.test${buildOrgAssessmentSectionRoute({
        slug: ACTOR.organizationSlug,
        assessmentId: "asm_1",
        section: AssessmentDetailSection.WorkingWithAi,
      })}`,
    );
    expect(body.untrustedContentNotice).toBe(
      WORKSPACE_MCP_UNTRUSTED_CONTENT_NOTICE,
    );
  });

  test("links each search match by kind, leaving role assessments unlinked", async () => {
    executeMock.mockResolvedValue({
      matches: [
        {
          kind: CopilotEntityKind.Candidate,
          id: "cand_1",
          label: "Ada",
          sublabel: null,
        },
        {
          kind: CopilotEntityKind.RoleAssessment,
          id: "ra_1",
          label: "Brief",
          sublabel: null,
        },
      ],
    });

    const { body } = await callTool(CopilotToolName.SearchWorkspace, {});

    expect(body.matches).toEqual([
      expect.objectContaining({
        appUrl: `https://app.test${buildOrgCandidateRoute({
          slug: ACTOR.organizationSlug,
          candidateProfileId: "cand_1",
        })}`,
      }),
      expect.objectContaining({ appUrl: null }),
    ]);
    expect(body).not.toHaveProperty("untrustedContentNotice");
  });

  test("wraps an array result so links can ride alongside it", async () => {
    executeMock.mockResolvedValue([{ roleId: "role_1", name: "Engineer" }]);

    const { body } = await callTool(CopilotToolName.ListRoles, {});

    expect(body.items).toEqual([
      expect.objectContaining({
        roleId: "role_1",
        appUrl: expect.stringContaining("role_1"),
      }),
    ]);
  });
});
