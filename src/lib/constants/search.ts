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

/** Redis key namespace for parsed query intents. */
export const SEARCH_INTENT_CACHE_PREFIX = "search-intent";

// The parse is deterministic given the query, the rubric version, and the model,
// and all three are inside the key — so this bounds Redis growth rather than
// staleness, and catches a provider that changed behind a stable model slug.
/** Lifetime of a cached query parse, in seconds. */
export const SEARCH_INTENT_CACHE_TTL_SECONDS = 86_400;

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

// A tiebreak, not a second ranking signal. The best attainable fused score is
// 2/(60+1) = 0.0328 and one rank position near the top is worth ~0.00026, so the
// largest possible bonus moves a candidate a few places and can never promote a
// weak match over a strong one.
/** Added per distinct chunk type a person matched on, beyond the first. */
export const SEARCH_CHUNK_TYPE_BONUS = 0.001;

/** Distinct chunk types the bonus counts before it saturates. */
export const SEARCH_CHUNK_TYPE_BONUS_MAX_TYPES = 3;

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
