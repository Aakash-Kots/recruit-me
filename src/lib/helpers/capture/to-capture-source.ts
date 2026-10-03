import { CaptureSource } from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum.
/** Read a stored capture source back as the enum, or nothing when unrecognised. */
export function toCaptureSource(value: string): CaptureSource | null {
  return Object.values(CaptureSource).find((entry) => entry === value) ?? null;
}
