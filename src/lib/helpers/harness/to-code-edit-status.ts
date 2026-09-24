import { CodeEditStatus } from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not assign
// to a string enum. An unknown value reads as proposed so an observed outcome can still land.
/** Read a stored code edit status back as the enum, defaulting to proposed. */
export function toCodeEditStatus(value: string): CodeEditStatus {
  return (
    Object.values(CodeEditStatus).find((entry) => entry === value) ??
    CodeEditStatus.Proposed
  );
}
