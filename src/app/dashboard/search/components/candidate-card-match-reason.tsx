import { CHUNK_TYPE_LABELS } from "@/lib/constants/chunks";
import { buildChunkSnippet } from "@/lib/helpers/search/build-chunk-snippet";
import type { SearchTerminalChunk } from "@/lib/schemas";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardMatchReasonProps = {
  chunks: SearchTerminalChunk[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Answers "why is this person here at all", which is the first question a
// reader has and the one a rank alone cannot settle. Only the top chunk: the
// other two are the same answer said again slightly worse.
/** The best-matching piece of this person's profile, in their own words. */
export function CandidateCardMatchReason({
  chunks,
}: CandidateCardMatchReasonProps) {
  const topChunk = chunks[0];
  if (topChunk === undefined) return null;

  return (
    <div className="flex flex-col items-start gap-2">
      <blockquote className="border-border text-muted-foreground border-l-2 pl-3 text-sm text-pretty">
        {buildChunkSnippet(topChunk.content)}
      </blockquote>
      <Badge variant="outline" className="font-normal">
        {CHUNK_TYPE_LABELS[topChunk.chunkType]}
      </Badge>
    </div>
  );
}
