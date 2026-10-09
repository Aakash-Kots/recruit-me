import type { IncidentMomentKeyInput } from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `M:` is its own prefix, not `O:`, because an `O:` key holds an L3 observation's
// uuid; the incident key and index keep a moment readable without a lookup.
/** A recording moment's evidence key, such as `M:X3:01`. */
export function toIncidentMomentKey({
  incidentKey,
  index,
}: IncidentMomentKeyInput): string {
  return `M:${incidentKey}:${String(index).padStart(2, "0")}`;
}
