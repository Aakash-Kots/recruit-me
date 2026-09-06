import { CallLinkKind } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored link kind back as the enum, defaulting to an unnamed service. */
export function toCallLinkKind(value: string): CallLinkKind {
  return (
    Object.values(CallLinkKind).find((entry) => entry === value) ??
    CallLinkKind.Other
  );
}
