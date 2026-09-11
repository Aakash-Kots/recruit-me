import { SandboxProviderKind } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored provider back as the enum, defaulting to E2B. */
export function toSandboxProviderKind(value: string): SandboxProviderKind {
  return (
    Object.values(SandboxProviderKind).find((entry) => entry === value) ??
    SandboxProviderKind.E2b
  );
}
