import type { SearchTerminalVerdict } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One subject can yield several claims (one per resume role plus the skills
// list), and a row face showing only subject and verdict would repeat itself.
/** Keep one verdict per subject and verdict pair, in the order they were ranked. */
export function selectDistinctVerdicts(
  verdicts: SearchTerminalVerdict[],
): SearchTerminalVerdict[] {
  return verdicts.filter(
    (verdict, index) =>
      verdicts.findIndex(
        (earlier) =>
          earlier.subject.toLowerCase() === verdict.subject.toLowerCase() &&
          earlier.verdict === verdict.verdict,
      ) === index,
  );
}
