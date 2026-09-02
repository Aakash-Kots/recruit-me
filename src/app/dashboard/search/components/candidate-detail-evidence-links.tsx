import { ArrowSquareOut } from "@phosphor-icons/react/ssr";
import type { SearchTerminalEvidence } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateDetailEvidenceLinksProps = {
  citedEvidence: SearchTerminalEvidence[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Behind the expansion rather than on the card face, where these labels are
// mostly repository names the Repositories section already shows. What they add
// is provenance — the exact rows a verdict rested on — and that belongs beside
// the verdicts, not beside the person.
/** The repositories and commits the verdicts above were decided from. */
export function CandidateDetailEvidenceLinks({
  citedEvidence,
}: CandidateDetailEvidenceLinksProps) {
  if (citedEvidence.length === 0) return null;

  return (
    <ul role="list" className="flex flex-wrap gap-x-4 gap-y-1">
      {citedEvidence.map((evidence) => (
        <li key={evidence.url}>
          <a
            href={evidence.url}
            target="_blank"
            rel="noreferrer"
            className="hover:text-primary inline-flex cursor-pointer items-center gap-1 font-mono text-xs transition-colors"
          >
            {evidence.label}
            <ArrowSquareOut aria-hidden className="size-3" />
          </a>
        </li>
      ))}
    </ul>
  );
}
