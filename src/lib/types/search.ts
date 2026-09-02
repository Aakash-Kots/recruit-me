import type { ChunkType } from "@/lib/enums/chunks";
import type { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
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

/** One recalled person after the cross-encoder has re-decided the ordering. */
export type RerankedCandidate = CandidateMatch & {
  /** Cross-encoder relevance, clamped into 0..1. */
  rerankScore: number;
};

/** The reranked shortlist, plus whether the reranker was actually reachable. */
export type RerankOutcome = {
  candidates: RerankedCandidate[];
  // False when the reranker failed and recall order was kept instead. Surfaced
  // because a silently degraded search otherwise looks identical to a healthy
  // one, which makes it impossible to debug from the outside.
  isRerankApplied: boolean;
};

/** One adjudicated claim relevant to this query, as a result carries it. */
export type SearchClaimVerdict = {
  profileClaimId: string;
  candidateProfileId: string;
  claimType: ClaimType;
  statement: string;
  subject: string;
  normalizedSubject: string;
  verdict: ClaimVerdict;
  confidence: number;
  rationale: string;
  adjudicatedAt: Date;
  citedRepositoryIds: string[];
  citedCommitIds: string[];
};

/** Which claims bear on this query, and how that was decided. */
export type ClaimRelevance = {
  verdicts: SearchClaimVerdict[];
  // Surfaced because SEARCH_CLAIM_RELEVANCE_MIN_SCORE is uncalibrated: a
  // threshold set wrong makes the evidence term vanish with nothing to point at.
  /** False when the reranker matched nothing and subject matching was used. */
  isRerankMatched: boolean;
};

/** One repository or commit a verdict rested on, resolved to something clickable. */
export type CitedEvidence = {
  label: string;
  url: string;
};

/** One quarter of a candidate's commit activity in one repository. */
export type CandidateActivityWindow = {
  candidateProfileId: string;
  githubRepositoryId: string;
  /** The quarter key the cluster was stored under, which is the depth unit. */
  windowKey: string;
  occurredAt: Date;
  languages: string[];
};

// Each term is already multiplied by its weight, so the parts sum to the score
// they explain. Reporting raw sub-scores instead would leave a reader unable to
// tell which term actually moved a result.
/** Every term's weighted contribution to one candidate's score. */
export type ScoreBreakdown = {
  relevance: number;
  evidence: number;
  recency: number;
  depth: number;
  /** Already negative, so the terms sum rather than needing a sign convention. */
  contradictionPenalty: number;
};

/** Every already-fetched signal one candidate's score is computed from. */
export type CompositeScoreInput = {
  rerankScore: number;
  /** Only the claims judged relevant to this query; irrelevant ones never count. */
  relevantVerdicts: SearchClaimVerdict[];
  activity: CandidateActivityWindow[];
  /** Query languages, so recency and depth read relevant activity rather than all. */
  languages: string[];
  /** Passed in rather than read, so the function stays pure and testable. */
  now: Date;
};

/** A scored candidate, with the parts that explain the total. */
export type CompositeScore = {
  finalScore: number;
  scoreBreakdown: ScoreBreakdown;
};

/** One ranked person, with everything a recruiter needs to interrogate the rank. */
export type SearchResult = RerankedCandidate & {
  finalScore: number;
  scoreBreakdown: ScoreBreakdown;
  claimVerdicts: SearchClaimVerdict[];
  citedEvidence: CitedEvidence[];
};

/** The ranked shortlist, plus whether the evidence term had anything to weigh. */
export type ScoredCandidates = {
  results: SearchResult[];
  relevantClaimCount: number;
};

/** A finished search: what was understood, and who came back. */
export type SearchOutcome = {
  intent: SearchIntent;
  retrieval: CandidateRetrieval;
  results: SearchResult[];
  /** True when the intent came from Redis rather than a model call. */
  isIntentCached: boolean;
  isRerankApplied: boolean;
  /** Relevant claims found across the shortlist; zero means the term is inactive. */
  relevantClaimCount: number;
};
