import { ClaimVerdict } from "@/lib/enums/claims";
import type { SearchTerminalVerdict } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** How many of a candidate's adjudicated claims landed on each verdict, zero-filled. */
export function countClaimVerdicts(
  verdicts: readonly SearchTerminalVerdict[],
): Record<ClaimVerdict, number> {
  const empty = Object.fromEntries(
    Object.values(ClaimVerdict).map((verdict) => [verdict, 0]),
  ) as Record<ClaimVerdict, number>;
  return verdicts.reduce(
    (counts, { verdict }) => ({ ...counts, [verdict]: counts[verdict] + 1 }),
    empty,
  );
}
