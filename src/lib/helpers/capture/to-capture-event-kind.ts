import { CaptureEventKind } from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum.
/** Read a stored capture event kind back as the enum, or nothing when unrecognised. */
export function toCaptureEventKind(value: string): CaptureEventKind | null {
  return (
    Object.values(CaptureEventKind).find((entry) => entry === value) ?? null
  );
}
