import type { VariantProps } from "class-variance-authority";
import { CLAIM_VERDICT_LABELS } from "@/lib/constants/claims";
import { ClaimVerdict } from "@/lib/enums/claims";
import { Badge, badgeVariants } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One prop, deliberately: no variant, no tone, no className, so it is
// structurally impossible for a caller to make one verdict outrank another.
type CandidateVerdictBadgeProps = {
  verdict: ClaimVerdict;
};

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The variant encodes whether OUR DATA could speak, never how good the person
// is. Filled means we found something to check against; outlined means we did
// not look, could not look, or found a conflict — three different facts that
// only the word may distinguish. No icon ever renders beside a verdict.
//
// Contradicted is not destructive: red beside a stranger's name on a recruiter's
// screen, where the only available action is rejection, is exactly the cost a
// false verdict imposes. Corroborated is not default, because that resolves to
// bg-primary, which in this theme is GitHub green.
const VERDICT_BADGE_VARIANTS: Record<ClaimVerdict, BadgeVariant> = {
  [ClaimVerdict.Corroborated]: "secondary",
  [ClaimVerdict.PartiallyCorroborated]: "secondary",
  [ClaimVerdict.Unsupported]: "outline",
  [ClaimVerdict.Contradicted]: "outline",
  [ClaimVerdict.NotVerifiable]: "outline",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One verdict, said in words with fill standing only for whether we could check. */
export function CandidateVerdictBadge({ verdict }: CandidateVerdictBadgeProps) {
  return (
    <Badge variant={VERDICT_BADGE_VARIANTS[verdict]} className="font-normal">
      {CLAIM_VERDICT_LABELS[verdict]}
    </Badge>
  );
}
