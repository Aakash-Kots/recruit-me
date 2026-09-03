import { ChunkEvidenceFamily, ChunkType } from "@/lib/enums/chunks";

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

// Pinned to the index model rather than reusing that constant: a stored vector and
// a query vector are only comparable inside one embedding space, the shared-space
// claim above is documented but unmeasured here, and a mismatch does not error —
// it silently returns garbage rankings. Naming the lever separately makes the
// eventual split to a cheaper query model a one-line change.
/** Voyage model that embeds search queries. */
export const VOYAGE_QUERY_MODEL = "voyage-4-large";

/** Display copy for each chunk type. */
export const CHUNK_TYPE_LABELS: Record<ChunkType, string> = {
  [ChunkType.ResumeExperience]: "Resume role",
  [ChunkType.ResumeSummary]: "Resume summary",
  [ChunkType.RepoSummary]: "Repository",
  [ChunkType.CommitCluster]: "Commit history",
  [ChunkType.ClaimStatement]: "Claim",
};

// A Record rather than a lookup with a fallback, so adding a sixth chunk type is
// a compile error here instead of silently defaulting into one family.
/** Which evidence family each chunk type belongs to. */
export const CHUNK_EVIDENCE_FAMILIES: Record<ChunkType, ChunkEvidenceFamily> = {
  [ChunkType.ResumeExperience]: ChunkEvidenceFamily.SelfReported,
  [ChunkType.ResumeSummary]: ChunkEvidenceFamily.SelfReported,
  [ChunkType.ClaimStatement]: ChunkEvidenceFamily.SelfReported,
  [ChunkType.RepoSummary]: ChunkEvidenceFamily.Observed,
  [ChunkType.CommitCluster]: ChunkEvidenceFamily.Observed,
};

// Baked into profile_chunk.embedding, so changing it is an embeddingVersion bump
// and a backfill, never an in-place edit.
/** Width of every stored embedding. */
export const CHUNK_EMBEDDING_DIMENSIONS = 1_024;

/** Active embedding generation; bump to build a new index beside the live one. */
export const CHUNK_EMBEDDING_VERSION = 1;

// Voyage's 120K-token ceiling binds before its 1,000-text one. At ~3 chars per
// token — chunk text is identifiers, not prose — 40 full chunks reach ~107K; the
// old prose estimate of 4 let 48 through on paper and 400ed on full profiles.
/** Chunks embedded per Voyage request. */
export const CHUNK_EMBED_BATCH_SIZE = 40;

/** Characters a chunk is truncated to, far inside the model's 32K context. */
export const CHUNK_MAX_CHARACTERS = 8_000;

// A cluster chunk is compared by fingerprint rather than by text, so without this
// a header change leaves every stored cluster on the old format forever.
/** Generation of the chunk text format a stored cluster chunk was rendered by. */
export const CHUNK_TEMPLATE_VERSION = 1;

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

// A quarter holding a handful of commits is a weekend of maintenance rather than
// a body of work, and the repo summary chunk already says the repository exists.
/** Non-excluded commits a repository quarter needs before it earns a summary. */
export const COMMIT_CLUSTER_MIN_COMMITS = 5;

// One completion each, so an unbounded history is an unbounded bill: 100
// repositories across 20 quarters would be 2,000 calls for a single profile.
/** Commit clusters one profile can hold, largest first. */
export const COMMIT_CLUSTER_MAX_PER_PROFILE = 40;

/** Commit messages fed to one summary call, most recent first. */
export const COMMIT_CLUSTER_MAX_MESSAGES = 60;

// Sixty messages at the ingestion cap would be a 120K-character prompt, and
// nearly all the signal is in the subject line and the first body paragraph.
/** Characters kept from each commit message. */
export const COMMIT_CLUSTER_MESSAGE_CHAR_LIMIT = 400;

// A header with no prose behind it embeds to noise, and it would then carry a
// fingerprint asserting it is current — so the next run would not retry it.
/** Shortest synthesized summary worth storing as a chunk. */
export const COMMIT_CLUSTER_MIN_SUMMARY_CHARACTERS = 80;

// Folded into the fingerprint. Bump it whenever the rubric in
// build-commit-cluster-messages.ts changes, or stored summaries never catch up.
/** Generation of the commit-summary prompt a stored summary was written by. */
export const COMMIT_CLUSTER_PROMPT_VERSION = 1;

// About retrieval-slot fairness, not spend: these are already-extracted rows and
// cost nothing to render, but 200 recall slots are shared with every other type.
/** Claim chunks one profile can hold, most recent role first. */
export const CLAIM_CHUNK_MAX_PER_PROFILE = 40;
