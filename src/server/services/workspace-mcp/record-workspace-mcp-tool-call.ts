import type { RecordWorkspaceMcpToolCallInput } from "@/lib/types/workspace-mcp";
import { db } from "@/server/db/client";
import { workspaceMcpToolCall } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Fired without awaiting once a call has its answer, so a slow or failed write
// never delays or fails the call; a lost row is logged, never retried.
/** Append one workspace MCP tool call to the access log, swallowing any write failure. */
export async function recordWorkspaceMcpToolCall({
  actor,
  toolName,
  subjectIds,
  status,
  errorCode,
  resultChars,
  durationMs,
}: RecordWorkspaceMcpToolCallInput): Promise<void> {
  try {
    await db.insert(workspaceMcpToolCall).values({
      organizationId: actor.organizationId,
      userId: actor.userId,
      clientId: actor.clientId,
      toolName,
      subjectIds,
      status,
      errorCode,
      resultChars,
      durationMs,
    });
  } catch (error) {
    console.error(
      `[workspace-mcp] access log write failed for ${toolName}:`,
      error,
    );
  }
}
