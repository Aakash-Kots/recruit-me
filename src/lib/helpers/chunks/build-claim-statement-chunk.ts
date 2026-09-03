import { CHUNK_MAX_CHARACTERS } from "@/lib/constants/chunks";
import { ChunkType } from "@/lib/enums/chunks";
import { formatChunkPeriod } from "@/lib/helpers/chunks/format-chunk-period";
import { matchLanguagesInText } from "@/lib/helpers/chunks/match-languages-in-text";
import type { BuiltChunk, ClaimStatementChunkInput } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The statement leads, unlike every other builder. Thirty claims off one role
// would otherwise all open with the same 60 characters of heading and pull their
// vectors together, which is the opposite of why they are chunked separately.
//
// The verdict is deliberately absent: a GitHub resync re-adjudicates without the
// claim changing, so folding it in would make every sync a full re-embed, and
// evidence already enters ranking through its own term.
/** Turn one claim into a chunk, led by the assertion a query would echo. */
export function buildClaimStatementChunk(
  input: ClaimStatementChunkInput,
): BuiltChunk {
  const { claim, experience } = input.pair;

  const period = formatChunkPeriod(experience);
  const context = `${experience.title} at ${experience.companyName}${
    period ? ` (${period})` : ""
  }. Subject: ${claim.subject}.`;
  const content = [claim.statement, context]
    .join("\n")
    .slice(0, CHUNK_MAX_CHARACTERS);

  return {
    chunkType: ChunkType.ClaimStatement,
    sourceId: claim.id,
    content,
    // Dated by the role, as in every other builder: a claim has no life of its
    // own, and startedOn would age a six-year current role as the oldest thing here.
    occurredAt: experience.isCurrent
      ? input.now
      : (experience.endedOn ?? experience.startedOn),
    // Matched against the text rather than taken from normalizedSubject, which
    // for a scale claim is something like "latency" — recruiters hard-filter
    // this column, and polluting it with non-languages breaks that filter.
    languages: matchLanguagesInText(content, input.normalizedSkillNames),
  };
}
