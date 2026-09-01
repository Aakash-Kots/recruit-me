// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// The voyage-4 general models share one embedding space, so the indexing model
// can be changed later without re-embedding. voyage-code-4 does not share it and
// must never be mixed into this column — the ranking would degrade silently.

// Indexing is offline, batched, and paid once per chunk, so quality outranks cost
// here. The Batch API is 33% cheaper but has a 12-hour window, and this runs on
// the path a candidate waits on after connecting GitHub.
/** Voyage model that embeds indexed chunks. */
export const VOYAGE_INDEX_MODEL = "voyage-4-large";

// Baked into profile_chunk.embedding, so changing it is an embeddingVersion bump
// and a backfill, never an in-place edit.
/** Width of every stored embedding. */
export const CHUNK_EMBEDDING_DIMENSIONS = 1_024;

/** Active embedding generation; bump to build a new index beside the live one. */
export const CHUNK_EMBEDDING_VERSION = 1;

// Voyage caps a request at 1,000 texts and 120K tokens for this model, and the
// token ceiling binds first. Sized against the worst case rather than the average:
// CHUNK_MAX_CHARACTERS is roughly 2K tokens, so 48 full-size chunks reach ~96K and
// still clear the cap. A batch tuned to typical chunks would fail only on the
// profiles with the most to say.
/** Chunks embedded per Voyage request. */
export const CHUNK_EMBED_BATCH_SIZE = 48;

/** Characters a chunk is truncated to, far inside the model's 32K context. */
export const CHUNK_MAX_CHARACTERS = 8_000;

// A repository carrying 200 bytes of shell script is not evidence of shell work,
// and indexing it as such makes the language filter meaningless.
/** Share of a repository's bytes a language needs to count toward it. */
export const REPO_LANGUAGE_MIN_BYTE_SHARE = 0.05;

// Voyage's rate-limit window is per-minute, so the step waits it out rather than
// backing off exponentially through the run's whole retry budget.
/** How long a throttled embedding step waits before retrying. */
export const VOYAGE_RATE_LIMIT_RETRY_DELAY_MS = 60_000;

/** Embedding runs executing in parallel across all candidates. */
export const CHUNKS_EMBED_CONCURRENCY_LIMIT = 5;

/** Attempts an embedding run makes before it fails. */
export const CHUNKS_EMBED_RETRIES = 3;
