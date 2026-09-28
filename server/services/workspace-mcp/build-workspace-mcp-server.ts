import { randomUUID } from "node:crypto";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import { z } from "zod/v4";
import {
  WORKSPACE_MCP_ORGANIZATION_RATE_LIMIT,
  WORKSPACE_MCP_RATE_LIMIT_WINDOW_SECONDS,
  WORKSPACE_MCP_TOOL_DESCRIPTIONS,
  WORKSPACE_MCP_TOOL_RESULT_MAX_CHARS,
  WORKSPACE_MCP_USER_RATE_LIMIT,
} from "@/lib/constants/workspace-mcp";
import { WorkspaceMcpToolCallStatus } from "@/lib/enums/workspace-mcp";
import { AppError } from "@/lib/errors/common";
import {
  WorkspaceMcpRateLimitedError,
  WorkspaceMcpResultTooLargeError,
} from "@/lib/errors/workspace-mcp";
import type { ToolDefinition } from "@/lib/types/ai";
import type { WorkspaceMcpToolName } from "@/lib/types/workspace-mcp";
import { redis } from "@/server/redis";
import { buildAssessmentTools } from "@/server/services/copilot/build-assessment-tools";
import { buildSearchWorkspaceTool } from "@/server/services/copilot/build-search-workspace-tool";
import { buildWorkspaceTools } from "@/server/services/copilot/build-workspace-tools";
import { recordWorkspaceMcpToolCall } from "@/server/services/workspace-mcp/record-workspace-mcp-tool-call";
import { WORKSPACE_MCP_SERVER_INFO } from "../../lib/constants/workspace-mcp";
import { collectToolSubjectIds } from "../../lib/helpers/workspace-mcp/collect-tool-subject-ids";
import { shapeWorkspaceMcpResult } from "../../lib/helpers/workspace-mcp/shape-workspace-mcp-result";
import {
  fillNullableKeys,
  toMcpInputSchema,
} from "../../lib/helpers/workspace-mcp/to-mcp-input-schema";
import type {
  BuildWorkspaceMcpServerInput,
  RunWorkspaceMcpToolCallInput,
  WorkspaceMcpToolCallOutcome,
  WorkspaceMcpToolEntry,
} from "../../lib/types/workspace-mcp";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceMcpErrorOutcomeInput = {
  status: WorkspaceMcpToolCallStatus;
  code: string;
  message: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RATE_LIMIT_KEY_PREFIX = "workspace-mcp";

const INVALID_ARGUMENTS_CODE = "INVALID_ARGUMENTS";

const INTERNAL_ERROR_CODE = "INTERNAL_ERROR";

// Per member per workspace, and per workspace across every connected member; a Redis
// outage degrades to per-instance counting, like the copilot's limiters.
const userRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: `${RATE_LIMIT_KEY_PREFIX}:user`,
  points: WORKSPACE_MCP_USER_RATE_LIMIT,
  duration: WORKSPACE_MCP_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: WORKSPACE_MCP_USER_RATE_LIMIT,
    duration: WORKSPACE_MCP_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

const organizationRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: `${RATE_LIMIT_KEY_PREFIX}:organization`,
  points: WORKSPACE_MCP_ORGANIZATION_RATE_LIMIT,
  duration: WORKSPACE_MCP_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: WORKSPACE_MCP_ORGANIZATION_RATE_LIMIT,
    duration: WORKSPACE_MCP_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Spend one point from a limiter, throwing a typed error that says when to retry once it is spent. */
async function spendRateLimit(
  limiter: RateLimiterRedis,
  key: string,
  limit: number,
): Promise<void> {
  try {
    await limiter.consume(key);
  } catch (error) {
    if (!(error instanceof RateLimiterRes)) throw error;
    throw new WorkspaceMcpRateLimitedError(
      limit,
      WORKSPACE_MCP_RATE_LIMIT_WINDOW_SECONDS,
      Math.ceil(error.msBeforeNext / 1000),
    );
  }
}

// A tool error is a result, not a protocol error, so the host's model reads the
// code and message and can correct its call.
/** A failed call as the host's model sees it: `isError` with a JSON `{ code, message }`. */
function toErrorOutcome({
  status,
  code,
  message,
}: WorkspaceMcpErrorOutcomeInput): WorkspaceMcpToolCallOutcome {
  const text = JSON.stringify({ code, message });
  return {
    result: { isError: true, content: [{ type: "text", text }] },
    status,
    errorCode: code,
    resultChars: text.length,
  };
}

/** Run one tool call through the rate limits, validation, execution and result cap. */
async function runToolCall({
  actor,
  entry,
  args,
}: RunWorkspaceMcpToolCallInput): Promise<WorkspaceMcpToolCallOutcome> {
  try {
    await spendRateLimit(
      userRateLimiter,
      `${actor.userId}:${actor.organizationId}`,
      WORKSPACE_MCP_USER_RATE_LIMIT,
    );
    await spendRateLimit(
      organizationRateLimiter,
      actor.organizationId,
      WORKSPACE_MCP_ORGANIZATION_RATE_LIMIT,
    );

    const filledArgs = fillNullableKeys(args, entry.inputSchema.nullableKeys);
    const parsed = entry.tool.inputSchema.safeParse(filledArgs);
    if (!parsed.success) {
      return toErrorOutcome({
        status: WorkspaceMcpToolCallStatus.Error,
        code: INVALID_ARGUMENTS_CODE,
        message: z.prettifyError(parsed.error),
      });
    }

    const result = await entry.tool.execute(parsed.data, { callId: randomUUID() });
    const text = JSON.stringify(
      shapeWorkspaceMcpResult({
        toolName: entry.tool.name,
        input: filledArgs,
        result,
        organizationSlug: actor.organizationSlug,
      }),
    );
    if (text.length > WORKSPACE_MCP_TOOL_RESULT_MAX_CHARS) {
      throw new WorkspaceMcpResultTooLargeError(WORKSPACE_MCP_TOOL_RESULT_MAX_CHARS);
    }
    return {
      result: { content: [{ type: "text", text }] },
      status: WorkspaceMcpToolCallStatus.Ok,
      errorCode: null,
      resultChars: text.length,
    };
  } catch (error) {
    if (error instanceof AppError) {
      return toErrorOutcome({
        status:
          error instanceof WorkspaceMcpRateLimitedError
            ? WorkspaceMcpToolCallStatus.RateLimited
            : WorkspaceMcpToolCallStatus.Error,
        code: error.code,
        message: error.message,
      });
    }
    console.error(`[workspace-mcp] ${entry.tool.name} failed:`, error);
    return toErrorOutcome({
      status: WorkspaceMcpToolCallStatus.Error,
      code: INTERNAL_ERROR_CODE,
      message: "The tool failed unexpectedly. Try again shortly.",
    });
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The low-level Server because the tools already carry zod schemas and our own
// descriptions; built per request, since the transport is stateless.
/** An MCP server exposing the copilot's read tools to one verified member of one workspace. */
export function buildWorkspaceMcpServer({
  actor,
  now,
}: BuildWorkspaceMcpServerInput): Server {
  const scope = {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
  };
  const tools = new Map<string, WorkspaceMcpToolEntry>(
    [
      buildSearchWorkspaceTool({ organizationId: actor.organizationId }),
      ...buildWorkspaceTools({ ...scope, now }),
      ...buildAssessmentTools(scope),
    ]
      .filter(
        (tool): tool is ToolDefinition<WorkspaceMcpToolName> =>
          Object.hasOwn(WORKSPACE_MCP_TOOL_DESCRIPTIONS, tool.name),
      )
      .map((tool) => [
        tool.name,
        {
          tool: { ...tool, description: WORKSPACE_MCP_TOOL_DESCRIPTIONS[tool.name] },
          inputSchema: toMcpInputSchema(tool.inputSchema),
        },
      ]),
  );

  const server = new Server(WORKSPACE_MCP_SERVER_INFO, {
    capabilities: { tools: {} },
  });

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [...tools.values()].map(({ tool, inputSchema }) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: { ...inputSchema.jsonSchema, type: "object" as const },
      annotations: { readOnlyHint: true, openWorldHint: false },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const entry = tools.get(request.params.name);
    if (entry === undefined) {
      throw new McpError(
        ErrorCode.InvalidParams,
        `Unknown tool: ${request.params.name}`,
      );
    }
    const args = request.params.arguments ?? {};
    const startedAt = Date.now();
    const outcome = await runToolCall({ actor, entry, args });
    void recordWorkspaceMcpToolCall({
      actor,
      toolName: entry.tool.name,
      subjectIds: collectToolSubjectIds(args),
      status: outcome.status,
      errorCode: outcome.errorCode,
      resultChars: outcome.resultChars,
      durationMs: Date.now() - startedAt,
    });
    return outcome.result;
  });

  return server;
}
