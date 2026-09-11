import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored sandbox status back as the enum, defaulting to creating. */
export function toWorkbenchSandboxStatus(value: string): WorkbenchSandboxStatus {
  return (
    Object.values(WorkbenchSandboxStatus).find((entry) => entry === value) ??
    WorkbenchSandboxStatus.Creating
  );
}
