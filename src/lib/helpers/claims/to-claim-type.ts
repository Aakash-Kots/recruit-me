import { ClaimType } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum.
/** Read a stored claim type back as the enum, or nothing when unrecognised. */
export function toClaimType(value: string): ClaimType | null {
  return Object.values(ClaimType).find((entry) => entry === value) ?? null;
}
