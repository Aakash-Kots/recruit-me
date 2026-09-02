import type { ChunkType } from "@/lib/enums/chunks";
import type { SearchIntent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Chunk text is deliberately absent from everything retrieval carries: selecting
// it on both paths moves up to 2 x 200 full-size chunks per search and fusion
// discards nearly all of it. The survivors are hydrated afterwards, by id.

/** One chunk as a single retrieval path ranked it. */
export type RankedChunk = {
  id: string;
  candidateProfileId: string;
  chunkType: ChunkType;
  /** The path's native score. Kept for debugging; fusion reads position, never this. */
  score: number;
};

/** One chunk after both ranked lists have been folded together. */
export type FusedChunk = {
  id: string;
  candidateProfileId: string;
  chunkType: ChunkType;
  fusedScore: number;
};

/** A fused chunk with its text attached, for the reader asking why this person. */
export type MatchedChunk = FusedChunk & {
  content: string;
};

/** Chunks collapsed onto one person, before any profile field is attached. */
export type AggregatedCandidate = {
  candidateProfileId: string;
  score: number;
  matchedChunks: FusedChunk[];
  /** Distinct chunk types that matched — the evidence-breadth signal the bonus reads. */
  matchedChunkTypeCount: number;
};

/** The profile fields a recalled person is rendered with. */
export type CandidateProfileSummary = {
  candidateProfileId: string;
  userId: string;
  name: string;
  headline: string | null;
  location: string | null;
  yearsExperience: number | null;
};

/** One recalled person, ready to render or to hand to reranking. */
export type CandidateMatch = CandidateProfileSummary & {
  score: number;
  matchedChunks: MatchedChunk[];
  matchedChunkTypeCount: number;
};

/** Chunks one path returned, plus whether the index could scan iteratively. */
export type VectorRetrieval = {
  chunks: RankedChunk[];
  /** False when the extension predates iterative scan, so recall may be short. */
  isIterativeScanEnabled: boolean;
};

/** Everything one recall run produced, including what each path contributed. */
export type CandidateRetrieval = {
  candidates: CandidateMatch[];
  vectorHitCount: number;
  fullTextHitCount: number;
  isIterativeScanEnabled: boolean;
};

/** A finished search: what was understood, and who came back. */
export type SearchOutcome = {
  intent: SearchIntent;
  retrieval: CandidateRetrieval;
  /** True when the intent came from Redis rather than a model call. */
  isIntentCached: boolean;
};
