import { CaptureCapability } from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum.
/** Read a stored capture capability back as the enum, or nothing when unrecognised. */
export function toCaptureCapability(value: string): CaptureCapability | null {
  return (
    Object.values(CaptureCapability).find((entry) => entry === value) ?? null
  );
}
