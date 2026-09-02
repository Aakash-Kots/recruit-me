import { ClaimVerdict } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum.
/** Read a stored verdict back as the enum, or nothing when unrecognised. */
export function toClaimVerdict(value: string): ClaimVerdict | null {
  return Object.values(ClaimVerdict).find((entry) => entry === value) ?? null;
}
