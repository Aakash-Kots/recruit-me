import { SandboxPurpose } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored sandbox purpose back as the enum, defaulting to work. */
export function toSandboxPurpose(value: string): SandboxPurpose {
  return (
    Object.values(SandboxPurpose).find((entry) => entry === value) ??
    SandboxPurpose.Work
  );
}
