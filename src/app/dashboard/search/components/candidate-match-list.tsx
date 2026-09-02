import { CHUNK_TYPE_LABELS } from "@/lib/constants/chunks";
import { CLAIM_VERDICT_LABELS } from "@/lib/constants/claims";
import { SEARCH_SNIPPET_MAX_CHARACTERS } from "@/lib/constants/search";
import type {
  ScoreBreakdown,
  SearchOutcome,
  SearchResult,
} from "@/lib/types/search";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateMatchListProps = {
  outcome: SearchOutcome;
};

type CandidateResultRowProps = {
  result: SearchResult;
};

type ScoreBreakdownRowProps = {
  breakdown: ScoreBreakdown;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Cut a chunk down to a readable snippet without slicing mid-word. */
function toSnippet(content: string): string {
  if (content.length <= SEARCH_SNIPPET_MAX_CHARACTERS) return content;

  const cut = content.slice(0, SEARCH_SNIPPET_MAX_CHARACTERS);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Raw and unstyled on purpose: this is the diagnostic that answers "which term
// moved this result", which is the only way to tell a bad weight from a bad
// retrieval. The recruiter-facing treatment is a separate concern.
function ScoreBreakdownRow({ breakdown }: ScoreBreakdownRowProps) {
  const terms = [
    { label: "relevance", value: breakdown.relevance },
    { label: "evidence", value: breakdown.evidence },
    { label: "recency", value: breakdown.recency },
    { label: "depth", value: breakdown.depth },
    { label: "contradiction", value: breakdown.contradictionPenalty },
  ];

  return (
    <p className="text-muted-foreground font-mono text-xs">
      {terms
        .map((term) => `${term.label} ${term.value.toFixed(4)}`)
        .join("  ·  ")}
    </p>
  );
}

function CandidateResultRow({ result }: CandidateResultRowProps) {
  return (
    <li className="border-border/60 flex flex-col gap-3 border-b py-4 last:border-b-0">
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <p className="font-medium">{result.name}</p>
          <p className="text-muted-foreground text-sm">
            {result.headline ?? "No headline"}
          </p>
        </div>
        <p className="text-muted-foreground shrink-0 font-mono text-xs">
          {result.finalScore.toFixed(4)}
        </p>
      </div>

      <ScoreBreakdownRow breakdown={result.scoreBreakdown} />

      {/* Deliberately plain text, with no colour and no icon. A green tick beside
          "corroborated" and anything red beside "no public data" would teach a
          reader in seconds that unverified means dishonest, and most senior work
          is private. */}
      {result.claimVerdicts.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {result.claimVerdicts.map((verdict) => (
            <li
              key={verdict.profileClaimId}
              className="text-muted-foreground text-sm"
            >
              {verdict.statement} — {CLAIM_VERDICT_LABELS[verdict.verdict]} (
              {verdict.confidence.toFixed(2)})
            </li>
          ))}
        </ul>
      ) : null}

      {result.citedEvidence.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {result.citedEvidence.map((citation) => (
            <li key={citation.url}>
              <a
                href={citation.url}
                target="_blank"
                rel="noreferrer"
                className="cursor-pointer font-mono text-xs underline underline-offset-2"
              >
                {citation.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="flex flex-col gap-2">
        {result.matchedChunks.map((chunk) => (
          <li key={chunk.id} className="flex flex-col gap-1">
            <Badge variant="outline" className="w-fit">
              {CHUNK_TYPE_LABELS[chunk.chunkType]}
            </Badge>
            <p className="text-muted-foreground text-sm">
              {toSnippet(chunk.content)}
            </p>
          </li>
        ))}
      </ul>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The ranked people, with the score breakdown and evidence behind each rank. */
export function CandidateMatchList({ outcome }: CandidateMatchListProps) {
  if (outcome.results.length === 0) {
    // The two causes look identical on the page and are completely different
    // problems, so the empty state has to say which one this is.
    const hasChunkHits =
      outcome.retrieval.vectorHitCount + outcome.retrieval.fullTextHitCount > 0;

    return (
      <Card>
        <CardContent className="text-muted-foreground py-8 text-center text-sm">
          {hasChunkHits
            ? "Chunks matched, but no profile survived hydration. Try a broader query."
            : "No chunks matched. If this is a fresh database, no profile has opted into search yet."}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent>
        <ul className="flex flex-col">
          {outcome.results.map((result) => (
            <CandidateResultRow
              key={result.candidateProfileId}
              result={result}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
