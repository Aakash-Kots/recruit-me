import { CHUNK_TYPE_LABELS } from "@/lib/constants/chunks";
import { SEARCH_SNIPPET_MAX_CHARACTERS } from "@/lib/constants/search";
import type { CandidateMatch, CandidateRetrieval } from "@/lib/types/search";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateMatchListProps = {
  retrieval: CandidateRetrieval;
};

type CandidateMatchRowProps = {
  candidate: CandidateMatch;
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

function CandidateMatchRow({ candidate }: CandidateMatchRowProps) {
  return (
    <li className="border-border/60 flex flex-col gap-3 border-b py-4 last:border-b-0">
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <p className="font-medium">{candidate.name}</p>
          <p className="text-muted-foreground text-sm">
            {candidate.headline ?? "No headline"}
          </p>
        </div>
        {/* Four places, not two: fused scores separate in the third and fourth
            digit, so two would render every candidate as 0.03. */}
        <p className="text-muted-foreground shrink-0 font-mono text-xs">
          {candidate.score.toFixed(4)}
        </p>
      </div>

      <p className="text-muted-foreground text-xs">
        Matched on {candidate.matchedChunkTypeCount}{" "}
        {candidate.matchedChunkTypeCount === 1 ? "source" : "sources"}
      </p>

      <ul className="flex flex-col gap-2">
        {candidate.matchedChunks.map((chunk) => (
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

/** The recalled people, with the evidence that surfaced each of them. */
export function CandidateMatchList({ retrieval }: CandidateMatchListProps) {
  if (retrieval.candidates.length === 0) {
    // The two causes look identical on the page and are completely different
    // problems, so the empty state has to say which one this is.
    const hasChunkHits =
      retrieval.vectorHitCount + retrieval.fullTextHitCount > 0;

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
          {retrieval.candidates.map((candidate) => (
            <CandidateMatchRow
              key={candidate.candidateProfileId}
              candidate={candidate}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
