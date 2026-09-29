import type { ChunkType } from "@/lib/enums/chunks";
import type { ClaimType, ClaimVerdict } from "@/lib/enums/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Chunk text is deliberately absent from everything retrieval carries: selecting
// it on both paths moves up to 2 x 200 full-size chunks per search and fusion
// discards nearly all of it. The survivors are hydrated afterwards, by id.

/** Anything one retrieval path ranked, keyed by id. */
export type RankedItem = {
  id: string;
  /** The path's native score. Kept for debugging; fusion reads position, never this. */
  score: number;
};

/** A ranked item after every list has been folded together by reciprocal rank. */
export type FusedItem<TItem extends RankedItem> = Omit<TItem, "score"> & {
  fusedScore: number;
};

/** One chunk as a single retrieval path ranked it. */
export type RankedChunk = {
  id: string;
  candidateProfileId: string;
  chunkType: ChunkType;
  /** The source row this chunk stands for; scoped by chunkType, since sources span tables. */
  sourceId: string;
  /** The path's native score. Kept for debugging; fusion reads position, never this. */
  score: number;
};

/** One chunk after both ranked lists have been folded together. */
export type FusedChunk = FusedItem<RankedChunk>;

/** A fused chunk with its text attached, for the reader asking why this person. */
export type MatchedChunk = FusedChunk & {
  content: string;
};

/** Chunks collapsed onto one person, before any profile field is attached. */
export type AggregatedCandidate = {
  candidateProfileId: string;
  score: number;
  matchedChunks: FusedChunk[];
  /** Distinct evidence families that matched — the breadth signal the bonus reads. */
  matchedEvidenceFamilyCount: number;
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
  matchedEvidenceFamilyCount: number;
};

/** Everything one recall run produced, including what each path contributed. */
export type CandidateRetrieval = {
  candidates: CandidateMatch[];
  vectorHitCount: number;
  fullTextHitCount: number;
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
  // Beside the breakdown rather than inside it, which holds weighted numbers
  // that sum. A penalty nobody can attribute cannot be reviewed for a false
  // positive, and a false contradiction can cost someone a job unseen.
  /** The claims whose contradicted verdicts drove the penalty, in verdict order. */
  contradictedClaimIds: string[];
};

// Public and non-fork only, and every field is a fact off the row rather than a
// sentence about it: a card renders chips and counts, and prose inside chunk
// text cannot be chipped.
/** One repository a result card shows, with the candidate's own footprint on it. */
export type CandidateRepository = {
  candidateProfileId: string;
  githubRepositoryId: string;
  ownerLogin: string;
  name: string;
  description: string | null;
  /** Significant languages, primary first — never the raw byte mix. */
  languages: string[];
  topics: string[];
  stargazerCount: number;
  /** Commits by this candidate, which is the only count that says anything about them. */
  candidateCommitCount: number;
  lastActiveAt: Date | null;
  /** True when this repository is part of why the candidate surfaced at all. */
  isMatched: boolean;
};

/** One frequency ranking over several lists of languages. */
export type RankLanguagesInput = {
  languageLists: string[][];
  limit: number;
};

/** One ranked person, with everything a recruiter needs to interrogate the rank. */
export type SearchResult = RerankedCandidate & {
  finalScore: number;
  scoreBreakdown: ScoreBreakdown;
  contradictedClaimIds: string[];
  claimVerdicts: SearchClaimVerdict[];
  citedEvidence: CitedEvidence[];
  repositories: CandidateRepository[];
};
