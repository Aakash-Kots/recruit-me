import { COPILOT_USER_AGENT_MARKERS } from "@/lib/constants/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Copilot posts through Claude Code's shared hook route, so the only provenance
// signal is the request User-Agent. A missing or unrecognized agent resolves to
// Claude Code, so an unknown client is never mislabeled Copilot.
/** Resolve which coding agent sent a hook from its request User-Agent. */
export function detectHookProvider(
  userAgent: string | undefined,
): AgentProviderKind {
  if (!userAgent) return AgentProviderKind.ClaudeCode;
  const normalized = userAgent.toLowerCase();
  const isCopilot = COPILOT_USER_AGENT_MARKERS.some((marker) =>
    normalized.includes(marker),
  );
  return isCopilot ? AgentProviderKind.Copilot : AgentProviderKind.ClaudeCode;
}
