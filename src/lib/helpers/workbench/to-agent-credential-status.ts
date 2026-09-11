import { AgentCredentialStatus } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are. An unknown value
// defaults to invalid so a corrupt row gates the agent rather than unlocking it.
/** Read a stored credential status back as the enum, defaulting to invalid. */
export function toAgentCredentialStatus(value: string): AgentCredentialStatus {
  return (
    Object.values(AgentCredentialStatus).find((entry) => entry === value) ??
    AgentCredentialStatus.Invalid
  );
}
