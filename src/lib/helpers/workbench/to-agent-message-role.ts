import { AgentMessageRole } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are. An unknown value
// defaults to system so a corrupt row reads as a note, never as candidate input.
/** Read a stored transcript role back as the enum, defaulting to system. */
export function toAgentMessageRole(value: string): AgentMessageRole {
  return (
    Object.values(AgentMessageRole).find((entry) => entry === value) ??
    AgentMessageRole.System
  );
}
