import { inArray } from "drizzle-orm";
import { SEARCH_CANDIDATE_LIMIT } from "@/lib/constants/search";
import { toCandidateDisplayName } from "@/lib/helpers/candidate-profile/to-candidate-display-name";
import { aggregateChunksToCandidates } from "@/lib/helpers/search/aggregate-chunks-to-candidates";
import { fuseByReciprocalRank } from "@/lib/helpers/search/fuse-by-reciprocal-rank";
import type { SearchIntent } from "@/lib/schemas";
import type {
  AggregatedCandidate,
  CandidateMatch,
  CandidateProfileSummary,
  CandidateRetrieval,
} from "@/lib/types/search";
import { dbRead } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";
import { findChunkContents } from "@/server/services/chunks/find-chunk-contents";
import {
  buildHardFilters,
  runFullTextRetrieval,
  runVectorRetrieval,
} from "@/server/services/search/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The embedding is passed in rather than computed here: its cache lives behind
// `server-only` Redis, and reaching that from a service would make this module
// unimportable from the Hono server and the workers.
type RetrieveCandidatesInput = {
  intent: SearchIntent;
  queryEmbedding: number[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read the profile fields the recalled people are rendered with. */
async function findCandidateProfiles(
  candidateProfileIds: string[],
): Promise<CandidateProfileSummary[]> {
  if (candidateProfileIds.length === 0) return [];

  const rows = await dbRead
    .select({
      candidateProfileId: candidateProfile.id,
      userId: candidateProfile.userId,
      displayName: candidateProfile.displayName,
      headline: candidateProfile.headline,
      location: candidateProfile.location,
      yearsExperience: candidateProfile.yearsExperience,
    })
    .from(candidateProfile)
    .where(inArray(candidateProfile.id, candidateProfileIds));

  return rows.map((row) => ({
    candidateProfileId: row.candidateProfileId,
    userId: row.userId,
    name: toCandidateDisplayName(row.displayName),
    headline: row.headline,
    location: row.location,
    yearsExperience: row.yearsExperience,
  }));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Run both recall paths, fuse them by rank, and collapse the result onto people.
 * Recall is the whole job here: missing nobody matters more than ordering well.
 */
export async function retrieveCandidates(
  input: RetrieveCandidatesInput,
): Promise<CandidateRetrieval> {
  const filters = buildHardFilters(input.intent);

  // In parallel because neither path informs the other, and the slower of the two
  // sets the latency floor either way.
  const [vectorChunks, fullTextChunks] = await Promise.all([
    runVectorRetrieval({ queryEmbedding: input.queryEmbedding, filters }),
    runFullTextRetrieval({
      semanticQuery: input.intent.semanticQuery,
      filters,
    }),
  ]);

  const aggregated = aggregateChunksToCandidates(
    fuseByReciprocalRank([vectorChunks, fullTextChunks]),
  ).slice(0, SEARCH_CANDIDATE_LIMIT);

  // Chunk text is fetched only for the survivors. Selecting it during retrieval
  // would move two full result sets of it and discard nearly all of them.
  const [profiles, contents] = await Promise.all([
    findCandidateProfiles(
      aggregated.map((candidate) => candidate.candidateProfileId),
    ),
    findChunkContents({
      chunkIds: aggregated.flatMap((candidate) =>
        candidate.matchedChunks.map((chunk) => chunk.id),
      ),
    }),
  ]);

  const profilesById = new Map(
    profiles.map((profile) => [profile.candidateProfileId, profile]),
  );
  const contentsById = new Map(
    contents.map((content) => [content.id, content.content]),
  );

  // A profile or chunk deleted between retrieval and hydration drops out rather
  // than rendering as a nameless row.
  const candidates: CandidateMatch[] = aggregated.flatMap(
    (candidate: AggregatedCandidate) => {
      const profile = profilesById.get(candidate.candidateProfileId);
      if (profile === undefined) return [];

      return [
        {
          ...profile,
          score: candidate.score,
          matchedEvidenceFamilyCount: candidate.matchedEvidenceFamilyCount,
          matchedChunks: candidate.matchedChunks.flatMap((chunk) => {
            const content = contentsById.get(chunk.id);
            return content === undefined ? [] : [{ ...chunk, content }];
          }),
        },
      ];
    },
  );

  return {
    candidates,
    vectorHitCount: vectorChunks.length,
    fullTextHitCount: fullTextChunks.length,
  };
}
