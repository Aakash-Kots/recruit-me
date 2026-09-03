import { ClaimVerdict } from "@/lib/enums/claims";
import { ScoreBreakdownTerm } from "@/lib/enums/search";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Folded into the intent cache key. Bump it whenever the rubric in
// build-query-understanding-messages.ts changes, or cached parses written by the
// old rubric keep being served until their TTL expires.
/** Generation of the query-understanding prompt a cached parse was written by. */
export const SEARCH_QUERY_UNDERSTANDING_PROMPT_VERSION = 1;

// Every accepted query is a paid model call, so the bound is on spend rather than
// on anything the parse cannot handle.
/** Longest recruiter query accepted, in characters. */
export const SEARCH_QUERY_MAX_CHARACTERS = 500;

// The one model call a recruiter sits and waits on, at low reasoning effort on
// a small parse. Past this the provider is queueing rather than thinking, and a
// search that says so beats one that shows a sentence for ten minutes.
/** Wall time the query parse may take before the search gives up on it. */
export const SEARCH_QUERY_UNDERSTANDING_TIMEOUT_MS = 25_000;

/** Redis key namespace for parsed query intents. */
export const SEARCH_INTENT_CACHE_PREFIX = "search-intent";

// The parse is deterministic given the query, the rubric version, and the model,
// and all three are inside the key — so this bounds Redis growth rather than
// staleness, and catches a provider that changed behind a stable model slug.
/** Lifetime of a cached query parse, in seconds. */
export const SEARCH_INTENT_CACHE_TTL_SECONDS = 86_400;

/** Redis key namespace for embedded query phrases. */
export const SEARCH_QUERY_EMBEDDING_CACHE_PREFIX = "search-query-embedding";

// Matched to the intent cache deliberately: both entries are written on the same
// miss, and a split lifetime means a search paying for half a cached pair.
/** Lifetime of a cached query embedding, in seconds. */
export const SEARCH_QUERY_EMBEDDING_CACHE_TTL_SECONDS = 86_400;

// Every accepted search is a paid parse plus one to four paid reranker calls, and
// the intent cache covers only the first. Set above real shortlist iteration and
// below a loop.
/** Searches one recruiter may run per window. */
export const SEARCH_RATE_LIMIT = 60;

/** Window the search rate limit is measured over, in seconds. */
export const SEARCH_RATE_LIMIT_WINDOW_SECONDS = 3_600;

// From the original reciprocal-rank-fusion paper. RRF's insensitivity to k is
// most of why it was chosen, so this is not worth tuning before there is a golden
// set to tune against.
/** Rank-fusion damping constant. */
export const SEARCH_RRF_K = 60;

// Per path, not combined. Fusion rewards agreement between the two paths, so both
// lists need enough depth for a chunk ranked mid-list in one and top in the other
// to survive into the fused result.
/** Chunks each retrieval path returns before fusion. */
export const SEARCH_CHUNK_CANDIDATE_LIMIT = 200;

/** People the recall stage hands downstream, once chunks are collapsed onto them. */
export const SEARCH_CANDIDATE_LIMIT = 50;

/** Best-matching chunks retained per person, as the evidence for why they surfaced. */
export const SEARCH_MATCHED_CHUNKS_PER_CANDIDATE = 3;

// Four rather than all of them: the card answers "what has this person actually
// built", and a list long enough to scroll stops answering it.
/** Repositories carried on one result, most relevant first. */
export const SEARCH_RESULT_REPOSITORY_LIMIT = 4;

// A tiebreak, not a second ranking signal. The best attainable fused score is
// 2/(60+1) = 0.0328 and one rank position near the top is worth ~0.00026, so the
// largest possible bonus moves a candidate a few places and can never promote a
// weak match over a strong one.
/** Added when a person matched on more than one family of evidence. */
export const SEARCH_EVIDENCE_FAMILY_BONUS = 0.001;

// There are only two families, so this saturates immediately. Kept as a named
// lever rather than inlined, because the ceiling is the thing worth arguing about.
/** Evidence families the bonus counts before it saturates. */
export const SEARCH_EVIDENCE_FAMILY_BONUS_MAX_FAMILIES = 2;

// The main recall knob for filtered approximate search. Raised well above
// pgvector's default of 40 because every query carries an isSearchable filter the
// HNSW graph cannot see, so the walk spends budget on rows the filter discards.
/** HNSW candidate-list size for one search. */
export const SEARCH_HNSW_EF_SEARCH = 200;

// relaxed_order over strict_order: it is materially faster and returns rows
// slightly out of order, which costs nothing here because fusion reads ranks
// coarsely and reranking re-decides the ordering downstream anyway.
/** pgvector iterative-scan mode, used only where the extension supports it. */
export const SEARCH_HNSW_ITERATIVE_SCAN_MODE = "relaxed_order";

/** Characters of a matched chunk shown as the snippet explaining a result. */
export const SEARCH_SNIPPET_MAX_CHARACTERS = 240;

// Not pinned beside the embedding models in constants/chunks.ts: those two must
// name the same space as the stored vectors, while a reranker has no
// relationship to what is indexed.
/** Voyage cross-encoder used to reorder recalled candidates. */
export const VOYAGE_RERANK_MODEL = "rerank-2.5";

/** People kept after reranking, and the number a recruiter actually reads. */
export const SEARCH_RERANK_TOP_K = 15;

// Voyage bills query tokens times document count plus the sum of document
// tokens, so document length is the only real cost lever on this call. Three
// matched chunks plus a headline sit well inside this; the cap is the guard
// against a pathological chunk, not the normal case.
/** Characters of one candidate's reranker document. */
export const SEARCH_RERANK_DOCUMENT_MAX_CHARACTERS = 4_000;

// Hand-tuned, not learned: with no click data there is nothing to fit, and a
// model fit to no data is neither honest nor debuggable. They sum to 1 so a
// composite score reads as a fraction. Provisional until there is a golden set.

/** Weight on cross-encoder relevance, which is what a search is mostly for. */
export const SEARCH_WEIGHT_RELEVANCE = 0.55;

/** Weight on adjudicated evidence — the term that makes this more than a search. */
export const SEARCH_WEIGHT_EVIDENCE = 0.25;

/** Weight on how recently the relevant work happened. */
export const SEARCH_WEIGHT_RECENCY = 0.12;

/** Weight on sustained contribution rather than a burst. */
export const SEARCH_WEIGHT_DEPTH = 0.08;

// `unsupported` is exactly 0.0 and never negative: most professional work is
// private, so a candidate we could not verify is unranked here rather than
// downranked. `contradicted` is 0.0 too, because its penalty is a separate term
// that stays tunable only while it is not entangled with supporting evidence.
/** Verdict contributions to the evidence score. */
export const VERDICT_WEIGHTS: Record<ClaimVerdict, number> = {
  [ClaimVerdict.Corroborated]: 1.0,
  [ClaimVerdict.PartiallyCorroborated]: 0.5,
  [ClaimVerdict.Unsupported]: 0.0,
  [ClaimVerdict.Contradicted]: 0.0,
  [ClaimVerdict.NotVerifiable]: 0.0,
};

// A saturation point rather than a claim count. Dividing by relevant claims
// would make an `unsupported` one cost its holder through the denominator: one
// corroborated claim beside one unsupported would score half what the
// corroborated claim scores alone.
/** Corroborated relevant claims at which the evidence score reaches its ceiling. */
export const SEARCH_EVIDENCE_SATURATION_CLAIMS = 3;

// Deliberately small. `contradicted` requires positive conflicting evidence, but
// the gathering logic is imperfect and a false positive does real harm to a real
// person's job search.
/** Score subtracted per contradicted relevant claim. */
export const SEARCH_CONTRADICTION_PENALTY_PER_CLAIM = 0.05;

/** Ceiling on the total penalty, so one contradiction can never bury a candidate. */
export const SEARCH_CONTRADICTION_PENALTY_CAP = 0.1;

// Two years, so work from the last year still scores well and work from six
// years ago scores about an eighth. Decay runs on activity in the query's
// languages, not on overall activity, or a prolific JavaScript developer reads
// as "recent" for a Rust query.
/** Age at which the recency score halves, in days. */
export const SEARCH_RECENCY_HALF_LIFE_DAYS = 730;

/** Quarters of relevant activity at which the depth score reaches its ceiling. */
export const SEARCH_DEPTH_TARGET_QUARTERS = 8;

// Half the target, so a single megarepo cannot carry a profile no matter how
// many quarters it spans. This is also what absorbs the per-repository commit
// cap that ingestion applies.
/** Quarters one repository may contribute to the depth score. */
export const SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP = 4;

// Measured on a thin sample: two realistic assertions over 40 stored claims
// scored 0.198 to 0.523, not the full 0..1, with the right match at 0.428 and
// 0.523. An absolute cut on a scale that compressed stays fragile both ways,
// which is why load-claim-verdicts.ts falls back to subject matching.
/** Reranker score above which a stored claim counts as relevant to the query. */
export const SEARCH_CLAIM_RELEVANCE_MIN_SCORE = 0.4;

// "Contradictions" rather than "Contradiction penalty": the value is already
// negative, so the sign says it is a subtraction and the word need not.
/** Display copy for each weighted term in a score breakdown. */
export const SCORE_BREAKDOWN_TERM_LABELS: Record<ScoreBreakdownTerm, string> = {
  [ScoreBreakdownTerm.Relevance]: "Relevance",
  [ScoreBreakdownTerm.Evidence]: "Evidence",
  [ScoreBreakdownTerm.Recency]: "Recency",
  [ScoreBreakdownTerm.Depth]: "Depth",
  [ScoreBreakdownTerm.ContradictionPenalty]: "Contradictions",
};
