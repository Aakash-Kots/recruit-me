import { CLAIM_VERDICT_LABELS } from "@/lib/constants/claims";
import { ClaimVerdict } from "@/lib/enums/claims";
import { cn } from "@/lib/helpers/common/cn";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One prop, deliberately: no variant, no tone, no className, so it is
// structurally impossible for a caller to make one verdict outrank another.
type CandidateVerdictBadgeProps = {
  verdict: ClaimVerdict;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The fill encodes whether OUR DATA could speak, never how good the person is.
// Filled means we found something to check against; outlined means we did not
// look, could not look, or found a conflict — three different facts that only
// the word may distinguish. No icon ever renders beside a verdict.
//
// Contradicted is never red: red beside a stranger's name on a recruiter's
// screen, where the only available action is rejection, is exactly the cost a
// false verdict imposes. Corroborated is never green, so fill never doubles
// as a judgement of how good the candidate is.
const VERDICT_BADGE_IS_FILLED: Record<ClaimVerdict, boolean> = {
  [ClaimVerdict.Corroborated]: true,
  [ClaimVerdict.PartiallyCorroborated]: true,
  [ClaimVerdict.Unsupported]: false,
  [ClaimVerdict.Contradicted]: false,
  [ClaimVerdict.NotVerifiable]: false,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One verdict, said in words with fill standing only for whether we could check. */
export function CandidateVerdictBadge({ verdict }: CandidateVerdictBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5.5 rounded-full px-2 text-xs font-normal",
        VERDICT_BADGE_IS_FILLED[verdict]
          ? "border-border bg-muted text-foreground"
          : "border-border text-muted-foreground",
      )}
    >
      {CLAIM_VERDICT_LABELS[verdict]}
    </Badge>
  );
}
