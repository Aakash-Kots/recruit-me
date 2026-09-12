import { AgentSessionStatus } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are. An unknown value
// defaults to errored so a corrupt row never reads as a live, promptable session.
/** Read a stored agent session status back as the enum, defaulting to errored. */
export function toAgentSessionStatus(value: string): AgentSessionStatus {
  return (
    Object.values(AgentSessionStatus).find((entry) => entry === value) ??
    AgentSessionStatus.Errored
  );
}
