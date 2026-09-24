import { CandidateVerdictBadge } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-verdict-badge";
import type { SearchTerminalVerdict } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateDetailVerdictsProps = {
  verdicts: SearchTerminalVerdict[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A separate component from the card face rather than the same one in a second
// mode: the face shows subject, verdict and what the verdict means, while this
// shows the claim as written, why we landed on it, and when.
/** Every relevant claim in full, with the reasoning behind each verdict. */
export function CandidateDetailVerdicts({
  verdicts,
}: CandidateDetailVerdictsProps) {
  if (verdicts.length === 0) return null;

  return (
    <dl className="flex flex-col gap-3">
      {verdicts.map((verdict) => (
        <div key={verdict.profileClaimId} className="flex flex-col gap-1">
          <dt className="flex flex-wrap items-center gap-2">
            <CandidateVerdictBadge verdict={verdict.verdict} />
            <span className="text-sm text-pretty">{verdict.statement}</span>
          </dt>
          <dd className="text-muted-foreground text-sm text-pretty">
            {verdict.rationale}
          </dd>
          <dd className="text-muted-foreground text-xs">
            {Math.round(verdict.confidence * 100)}% confidence · checked{" "}
            {/* Sliced rather than locale-formatted: the server and the browser
                resolve a locale differently and the mismatch is a hydration error. */}
            <time dateTime={verdict.adjudicatedAt}>
              {verdict.adjudicatedAt.slice(0, 10)}
            </time>
          </dd>
        </div>
      ))}
    </dl>
  );
}
