import { CandidateVerdictBadge } from "@/app/org/[orgSlug]/search/components/candidate-verdict-badge";
import { CLAIM_VERDICT_EXPLANATIONS } from "@/lib/constants/claims";
import { SEARCH_CANDIDATE_CARD_VERDICT_LIMIT } from "@/lib/constants/search-terminal";
import type { SearchTerminalVerdict } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardVerdictsProps = {
  verdicts: SearchTerminalVerdict[];
  /** The N in `open N`, so the overflow line can name the command showing the rest. */
  ordinal: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The same subject legitimately produces several claims — one per resume role
// that mentioned it, plus one from the skills list — and they adjudicate
// separately because their assertion windows differ. On the face, which shows
// only the subject and the verdict, identical pairs read as a rendering bug.
// The expansion still lists every one, with the statement that distinguishes it.
/** Keep one row per subject and verdict, in the order they were ranked. */
function toDistinctRows(
  verdicts: SearchTerminalVerdict[],
): SearchTerminalVerdict[] {
  const seen = new Set<string>();
  return verdicts.filter((verdict) => {
    const key = `${verdict.subject.toLowerCase()}|${verdict.verdict}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The empty case renders a sentence rather than nothing. Silence where the
// verified claims would be reads as a judgement about the person, when it is
// only a statement about which of their claims this query happened to touch.
/** The claims this query touched, each with what we could and could not check. */
export function CandidateCardVerdicts({
  verdicts,
  ordinal,
}: CandidateCardVerdictsProps) {
  if (verdicts.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-pretty">
        No claims from this resume bore on this query, so nothing was checked for
        it.
      </p>
    );
  }

  const distinct = toDistinctRows(verdicts);
  const shown = distinct.slice(0, SEARCH_CANDIDATE_CARD_VERDICT_LIMIT);
  const remaining = distinct.length - shown.length;

  return (
    <div className="flex flex-col gap-2">
      <dl className="flex flex-col gap-2">
        {shown.map((verdict) => (
          <div
            key={verdict.profileClaimId}
            className="grid gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,10rem)_auto_minmax(0,1fr)] sm:items-baseline"
          >
            <dt className="text-sm font-medium">{verdict.subject}</dt>
            {/* The word is inside the badge, so fill is never the only signal. */}
            <dd>
              <CandidateVerdictBadge verdict={verdict.verdict} />
            </dd>
            <dd className="text-muted-foreground text-sm text-pretty">
              {CLAIM_VERDICT_EXPLANATIONS[verdict.verdict]}
            </dd>
          </div>
        ))}
      </dl>

      {remaining > 0 ? (
        <p className="text-muted-foreground text-sm">
          {remaining} more {remaining === 1 ? "claim" : "claims"} — type{" "}
          <code>open {ordinal}</code>
        </p>
      ) : null}
    </div>
  );
}
