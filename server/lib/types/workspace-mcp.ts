import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { WorkspaceMcpToolCallStatus } from "@/lib/enums/workspace-mcp";
import type { ToolDefinition } from "@/lib/types/ai";
import type { WorkspaceMcpActor, WorkspaceMcpToolName } from "@/lib/types/workspace-mcp";
import type { WorkspaceMcpAuthError } from "../enums/workspace-mcp";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// MCP hosts may omit an optional argument where the copilot's strict schema made the
// model send null, so the keys that accept null are carried alongside the schema.
/** A tool's MCP input schema and the top-level keys it fills with null when omitted. */
export type McpInputSchema = {
  jsonSchema: Record<string, unknown>;
  nullableKeys: string[];
};

/** One tool result on its way out, with the call it answers. */
export type WorkspaceMcpResultInput = {
  toolName: WorkspaceMcpToolName;
  input: Record<string, unknown>;
  result: unknown;
  organizationSlug: string;
};

/** What a workspace MCP server is built for: the verified caller and the request's clock. */
export type BuildWorkspaceMcpServerInput = {
  actor: WorkspaceMcpActor;
  now: Date;
};

/** The parts of an RFC 6750 bearer challenge a refused MCP request carries. */
export type WorkspaceMcpAuthChallengeInput = {
  /** Omitted when the request carried no token at all, per RFC 6750 §3.1. */
  error?: WorkspaceMcpAuthError;
  apiBaseUrl: string;
};

/** One tool the workspace MCP serves, with its input schema already in MCP form. */
export type WorkspaceMcpToolEntry = {
  tool: ToolDefinition<WorkspaceMcpToolName>;
  inputSchema: McpInputSchema;
};

/** One tool call to answer, from a verified caller with the host's raw arguments. */
export type RunWorkspaceMcpToolCallInput = {
  actor: WorkspaceMcpActor;
  entry: WorkspaceMcpToolEntry;
  args: Record<string, unknown>;
};

/** What one tool call returned to the host, and how the access log records it. */
export type WorkspaceMcpToolCallOutcome = {
  result: CallToolResult;
  status: WorkspaceMcpToolCallStatus;
  errorCode: string | null;
  resultChars: number;
};
