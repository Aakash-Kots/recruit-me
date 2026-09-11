import { AgentProviderKind } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored agent provider back as the enum, defaulting to Claude Code. */
export function toAgentProviderKind(value: string): AgentProviderKind {
  return (
    Object.values(AgentProviderKind).find((entry) => entry === value) ??
    AgentProviderKind.ClaudeCode
  );
}
