import { formatDistanceStrict } from "date-fns";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FormatTimeDistanceInput = {
  from: Date;
  to: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Floored in the coarsest whole unit, so "6 days" never overstates the gap; the
// caller supplies the direction ("due in", "overdue by", "ago").
/** The gap between two instants, either way round: "6 days", "5 hours", "1 minute". */
export function formatTimeDistance({ from, to }: FormatTimeDistanceInput): string {
  return formatDistanceStrict(to, from, { roundingMethod: "floor" });
}
