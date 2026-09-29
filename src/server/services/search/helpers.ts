import {
  and,
  arrayOverlaps,
  cosineDistance,
  desc,
  eq,
  inArray,
  isNotNull,
  type SQL,
  sql,
} from "drizzle-orm";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import {
  SEARCH_CHUNK_CANDIDATE_LIMIT,
  SEARCH_HNSW_EF_SEARCH,
  SEARCH_HNSW_ITERATIVE_SCAN_MODE,
} from "@/lib/constants/search";
import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { toChunkType } from "@/lib/helpers/chunks/to-chunk-type";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import { toClaimVerdict } from "@/lib/helpers/claims/to-claim-verdict";
import type { SearchIntent } from "@/lib/schemas";
import type { RankedChunk, SearchClaimVerdict } from "@/lib/types/search";
import {
  type DbOrTransaction,
  type DrizzleTransaction,
  dbRead,
} from "@/server/db/client";
import {
  candidateProfile,
  claimEvidence,
  profileChunk,
  profileClaim,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VectorRetrievalInput = {
  queryEmbedding: number[];
  filters: SQL[];
};

type FullTextRetrievalInput = {
  semanticQuery: string;
  filters: SQL[];
};

type ReadAdjudicatedClaimVerdictsInput = {
  candidateProfileIds: string[];
  database?: DbOrTransaction;
};

type RetrievedRow = {
  id: string;
  candidateProfileId: string;
  chunkType: string;
  sourceId: string;
  score: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Byte-identical to the expression behind profile_chunk_content_fts_idx. The
// two-argument form matters: to_tsvector(content) is STABLE rather than
// IMMUTABLE and can never use the index, so a search would sequentially scan
// every chunk and nothing would report that it had.
const CONTENT_TS_VECTOR = sql`to_tsvector('english', ${profileChunk.content})`;

// Probed once per process rather than attempted: pgvector reserves the hnsw. GUC
// prefix, so on an extension older than 0.8 the SET raises inside the transaction
// and poisons every statement after it — a try/catch would cost the retrieval.
let iterativeScanSupport: Promise<boolean> | null = null;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Exported so every caller setting this GUC shares one memoized probe: two
// copies would be two pg_settings reads and two chances to disagree.
/** Whether this database's pgvector can keep scanning until the filter is satisfied. */
export function supportsIterativeScan(): Promise<boolean> {
  iterativeScanSupport ??= dbRead
    .execute(
      sql`select count(*)::int as present from pg_settings where name = 'hnsw.iterative_scan'`,
    )
    .then((result) => {
      const isSupported = Number(result.rows[0]?.present ?? 0) > 0;
      // Logged rather than streamed: recall being short of what the filters allow
      // is a fact about this database's extension version, and the recruiter
      // reading the results cannot act on it.
      if (!isSupported) {
        console.warn(
          "[search] pgvector cannot scan iteratively; recall may be short of what the filters allow.",
        );
      }
      return isSupported;
    })
    .catch(() => false);

  return iterativeScanSupport;
}

// Shared by search, which then filters these down to the claims one query is
// asking about, and by the role candidate page, which shows every one of them.
/** Every adjudicated verdict on these people, narrowed to the enums. */
export async function readAdjudicatedClaimVerdicts({
  candidateProfileIds,
  database = dbRead,
}: ReadAdjudicatedClaimVerdictsInput): Promise<SearchClaimVerdict[]> {
  if (candidateProfileIds.length === 0) return [];

  const rows = await database
    .select({
      profileClaimId: profileClaim.id,
      candidateProfileId: profileClaim.candidateProfileId,
      claimType: profileClaim.claimType,
      statement: profileClaim.statement,
      subject: profileClaim.subject,
      normalizedSubject: profileClaim.normalizedSubject,
      verdict: claimEvidence.verdict,
      confidence: claimEvidence.confidence,
      rationale: claimEvidence.rationale,
      adjudicatedAt: claimEvidence.adjudicatedAt,
      citedRepositoryIds: claimEvidence.citedRepositoryIds,
      citedCommitIds: claimEvidence.citedCommitIds,
    })
    .from(claimEvidence)
    .innerJoin(profileClaim, eq(profileClaim.id, claimEvidence.profileClaimId))
    .where(
      and(
        inArray(profileClaim.candidateProfileId, candidateProfileIds),
        // Per-version unique key, so an unfiltered read would return both
        // generations side by side after a bump.
        eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION),
      ),
    );

  // Narrowed at the boundary so the scorer indexes VERDICT_WEIGHTS with an enum
  // rather than whatever string the column happened to hold.
  return rows.flatMap((row) => {
    const verdict = toClaimVerdict(row.verdict);
    const claimType = toClaimType(row.claimType);
    if (!verdict || !claimType) return [];
    return [{ ...row, verdict, claimType }];
  });
}

/** Narrow retrieved rows to the enum, dropping any chunk type we cannot read. */
function toRankedChunks(rows: RetrievedRow[]): RankedChunk[] {
  return rows.flatMap((row) => {
    const chunkType = toChunkType(row.chunkType);
    if (chunkType === null) return [];
    return [
      {
        id: row.id,
        candidateProfileId: row.candidateProfileId,
        chunkType,
        sourceId: row.sourceId,
        score: Number(row.score),
      },
    ];
  });
}

/**
 * The constraints both retrieval paths share. They must see the same corpus, or
 * agreement between them stops being evidence of anything.
 */
export function buildHardFilters(intent: SearchIntent): SQL[] {
  const filters: SQL[] = [
    // In the query, never a post-filter. Someone who has not opted in must never
    // appear, and a post-filter is a thing that can be forgotten.
    eq(candidateProfile.isSearchable, true),
    eq(profileChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
    // Applied to the full-text path too. An unembedded chunk is still searchable
    // text, but letting one path see rows the other structurally cannot makes
    // agreement between them meaningless — and fusion rewards agreement.
    isNotNull(profileChunk.embedding),
  ];

  // A searcher currently sees themselves, and CandidateCardHeader lets them
  // shortlist themselves for the same reason. Both reverse together once there
  // is a second profile: add ne(candidateProfile.userId, viewerUserId) here.

  // minYearsExperience and locations are parsed but never filtered on:
  // candidate_profile.years_experience and .location have no writer yet, so every
  // row is null and either filter would silently return nobody. The page shows
  // them as unapplied rather than letting a filter act invisibly.

  // Empty must produce no filter at all — `languages && ARRAY[]::text[]` is false
  // for every row, so an unfiltered query would silently return nobody.
  // arrayOverlaps rather than a hand-written `&&`: the sql template flattens a JS
  // array into one parameter per element, so the cast lands on a bare string and
  // Postgres rejects it as a malformed array literal.
  if (intent.languages.length > 0) {
    filters.push(arrayOverlaps(profileChunk.languages, intent.languages));
  }

  return filters;
}

// Any-term, not all-terms. Both websearch_to_tsquery and plainto_tsquery join
// lexemes with AND, which on a phrase-length query means a chunk must contain
// every word: measured against this corpus that returned nothing for four of
// six realistic queries, silently collapsing the hybrid back to pure vector.
// ts_rank still ranks by how many terms hit, and precision is reranking's job.
//
// plainto_tsquery rather than websearch_to_tsquery as the base: it discards
// operator syntax entirely, so a stray `-term` cannot become a negation that
// OR-ing would invert into "match everything else". A query of only stop words
// yields an empty tsquery, which casts cleanly and matches nothing.
/** A tsquery matching any of the query's terms, with its operator syntax discarded. */
export function buildAnyTermTsQuery(query: string): SQL {
  return sql`replace(plainto_tsquery('english', ${query})::text, '&', '|')::tsquery`;
}

/** Run one read with the HNSW recall knobs set for its transaction only. */
export async function withHnswSearchSettings<TResult>(
  run: (transaction: DrizzleTransaction) => Promise<TResult>,
): Promise<TResult> {
  const isIterativeScanEnabled = await supportsIterativeScan();

  // dbRead directly, with no caller-supplied handle: this owns its transaction in
  // order to scope SET LOCAL, and a handle that was already a transaction would
  // turn that into a savepoint with different semantics.
  return dbRead.transaction(async (transaction) => {
    // SET LOCAL takes no bind parameters, so the value is interpolated after
    // being forced to an integer. Without LOCAL the setting would persist on
    // whichever pooled backend serves the next, unrelated request.
    await transaction.execute(
      sql.raw(`SET LOCAL hnsw.ef_search = ${Math.trunc(SEARCH_HNSW_EF_SEARCH)}`),
    );
    if (isIterativeScanEnabled) {
      await transaction.execute(
        sql.raw(
          `SET LOCAL hnsw.iterative_scan = ${SEARCH_HNSW_ITERATIVE_SCAN_MODE}`,
        ),
      );
    }
    return run(transaction);
  });
}

/** Approximate-nearest-neighbour recall, with the index knobs scoped to one transaction. */
export async function runVectorRetrieval(
  input: VectorRetrievalInput,
): Promise<RankedChunk[]> {
  const distance = cosineDistance(profileChunk.embedding, input.queryEmbedding);

  const rows = await withHnswSearchSettings((transaction) =>
    transaction
      .select({
        id: profileChunk.id,
        candidateProfileId: profileChunk.candidateProfileId,
        chunkType: profileChunk.chunkType,
        sourceId: profileChunk.sourceId,
        score: sql<number>`1 - (${distance})`,
      })
      .from(profileChunk)
      .innerJoin(
        candidateProfile,
        eq(profileChunk.candidateProfileId, candidateProfile.id),
      )
      .where(and(...input.filters))
      // Ascending on the raw distance operator. Ordering by `1 - distance`
      // descending is the same ranking, but the planner cannot match it to the
      // HNSW index and silently sequentially scans every chunk instead.
      .orderBy(distance)
      .limit(SEARCH_CHUNK_CANDIDATE_LIMIT),
  );

  return toRankedChunks(rows);
}

/** Sparse recall over the same chunks, which is what keeps literals honest. */
export async function runFullTextRetrieval(
  input: FullTextRetrievalInput,
): Promise<RankedChunk[]> {
  if (input.semanticQuery.trim().length === 0) return [];

  const tsQuery = buildAnyTermTsQuery(input.semanticQuery);
  const rank = sql<number>`ts_rank(${CONTENT_TS_VECTOR}, ${tsQuery})`;

  const rows = await dbRead
    .select({
      id: profileChunk.id,
      candidateProfileId: profileChunk.candidateProfileId,
      chunkType: profileChunk.chunkType,
      sourceId: profileChunk.sourceId,
      score: rank,
    })
    .from(profileChunk)
    .innerJoin(
      candidateProfile,
      eq(profileChunk.candidateProfileId, candidateProfile.id),
    )
    .where(and(sql`${CONTENT_TS_VECTOR} @@ ${tsQuery}`, ...input.filters))
    .orderBy(desc(rank))
    .limit(SEARCH_CHUNK_CANDIDATE_LIMIT);

  return toRankedChunks(rows);
}
