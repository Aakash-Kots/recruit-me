import { CallKind } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored call kind back as the enum, defaulting to a plain call. */
export function toCallKind(value: string): CallKind {
  return (
    Object.values(CallKind).find((entry) => entry === value) ?? CallKind.Custom
  );
}
