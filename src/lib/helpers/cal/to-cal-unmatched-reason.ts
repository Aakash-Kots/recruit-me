import { CalUnmatchedReason } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored unmatched reason back as the enum. */
export function toCalUnmatchedReason(value: string): CalUnmatchedReason {
  return (
    Object.values(CalUnmatchedReason).find((entry) => entry === value) ??
    CalUnmatchedReason.RefMissing
  );
}
