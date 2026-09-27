import { CodeEditOrigin } from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not assign
// to a string enum. An unknown value reads as human so it is never credited to the agent.
/** Read a stored code edit origin back as the enum, defaulting to human. */
export function toCodeEditOrigin(value: string): CodeEditOrigin {
  return (
    Object.values(CodeEditOrigin).find((entry) => entry === value) ??
    CodeEditOrigin.Human
  );
}
