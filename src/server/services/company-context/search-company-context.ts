import {
  and,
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
  COMPANY_CONTEXT_RERANK_CANDIDATE_LIMIT,
  COMPANY_CONTEXT_SEARCH_CANDIDATE_LIMIT,
} from "@/lib/constants/company-context";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  CompanyDocumentStatus,
  type CompanyDocumentType,
} from "@/lib/enums/company-context";
import { VoyageRequestError } from "@/lib/errors/ai";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import { fuseByReciprocalRank } from "@/lib/helpers/search/fuse-by-reciprocal-rank";
import type {
  CompanyContextHit,
  CompanyContextSearchResult,
} from "@/lib/types/company-context";
import type { RankedItem } from "@/lib/types/search";
import { rerankDocuments } from "@/server/ai/voyage";
import { dbRead } from "@/server/db/client";
import { companyChunk, companyDocument } from "@/server/db/schema";
import {
  buildAnyTermTsQuery,
  withHnswSearchSettings,
} from "@/server/services/search/helpers";
import { resolveQueryEmbedding } from "@/server/services/search/resolve-query-embedding";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyRetrievalScope = {
  organizationId: string;
  documentTypes: CompanyDocumentType[] | null;
};

type CompanyContextSearchInput = CompanyRetrievalScope & {
  query: string;
  limit: number;
};

type CompanyVectorRetrievalInput = CompanyRetrievalScope & {
  queryEmbedding: number[];
};

type CompanyFullTextRetrievalInput = CompanyRetrievalScope & {
  query: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Byte-identical to the expression behind company_chunk_content_fts_idx; any
// other form of it cannot use the index and scans every chunk.
const COMPANY_CONTENT_TS_VECTOR = sql`to_tsvector('english', ${companyChunk.content})`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The workspace filter sits inside each query, never after it: a post-filter
// could return another workspace's chunks when this one has too few to fill the limit.
function buildCompanyRetrievalFilters({
  organizationId,
  documentTypes,
}: CompanyRetrievalScope): SQL[] {
  const filters = [
    eq(companyChunk.organizationId, organizationId),
    eq(companyChunk.embeddingVersion, CHUNK_EMBEDDING_VERSION),
    eq(companyDocument.status, CompanyDocumentStatus.Indexed),
  ];
  return documentTypes === null
    ? filters
    : [...filters, inArray(companyDocument.documentType, documentTypes)];
}

/** Nearest company chunks to a query vector within one workspace. */
async function runCompanyVectorRetrieval({
  queryEmbedding,
  ...scope
}: CompanyVectorRetrievalInput): Promise<RankedItem[]> {
  const distance = cosineDistance(companyChunk.embedding, queryEmbedding);

  const rows = await withHnswSearchSettings((transaction) =>
    transaction
      .select({ id: companyChunk.id, score: sql<number>`1 - (${distance})` })
      .from(companyChunk)
      .innerJoin(
        companyDocument,
        eq(companyChunk.documentId, companyDocument.id),
      )
      .where(
        and(
          isNotNull(companyChunk.embedding),
          ...buildCompanyRetrievalFilters(scope),
        ),
      )
      // The raw distance, ascending, is the only ordering the planner matches to the HNSW index.
      .orderBy(distance)
      .limit(COMPANY_CONTEXT_SEARCH_CANDIDATE_LIMIT),
  );

  return rows.map((row) => ({ id: row.id, score: Number(row.score) }));
}

// Filtered to embedded chunks as well, so both paths rank the same rows and
// fusion's reward for agreement stays meaningful.
/** Any-term full-text matches for a query within one workspace's company chunks. */
async function runCompanyFullTextRetrieval({
  query,
  ...scope
}: CompanyFullTextRetrievalInput): Promise<RankedItem[]> {
  if (query.trim().length === 0) return [];

  const tsQuery = buildAnyTermTsQuery(query);
  const rank = sql<number>`ts_rank(${COMPANY_CONTENT_TS_VECTOR}, ${tsQuery})`;

  const rows = await dbRead
    .select({ id: companyChunk.id, score: rank })
    .from(companyChunk)
    .innerJoin(companyDocument, eq(companyChunk.documentId, companyDocument.id))
    .where(
      and(
        sql`${COMPANY_CONTENT_TS_VECTOR} @@ ${tsQuery}`,
        isNotNull(companyChunk.embedding),
        ...buildCompanyRetrievalFilters(scope),
      ),
    )
    .orderBy(desc(rank))
    .limit(COMPANY_CONTEXT_SEARCH_CANDIDATE_LIMIT);

  return rows.map((row) => ({ id: row.id, score: Number(row.score) }));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Workspace-scoped hybrid search over indexed company docs, reranked, best first. */
export async function searchCompanyContext({
  organizationId,
  query,
  documentTypes,
  limit,
}: CompanyContextSearchInput): Promise<CompanyContextSearchResult> {
  const queryEmbedding = await resolveQueryEmbedding(query);
  const [vectorHits, fullTextHits] = await Promise.all([
    runCompanyVectorRetrieval({
      organizationId,
      documentTypes,
      queryEmbedding,
    }),
    runCompanyFullTextRetrieval({ organizationId, documentTypes, query }),
  ]);

  const fused = fuseByReciprocalRank([vectorHits, fullTextHits]).slice(
    0,
    COMPANY_CONTEXT_RERANK_CANDIDATE_LIMIT,
  );
  if (fused.length === 0) return { hits: [], isRerankApplied: false };

  const rows = await dbRead
    .select({
      chunkId: companyChunk.id,
      documentId: companyDocument.id,
      documentTitle: companyDocument.title,
      documentUri: companyDocument.uri,
      documentType: companyDocument.documentType,
      headingPath: companyChunk.headingPath,
      contextPrefix: companyChunk.contextPrefix,
      content: companyChunk.content,
    })
    .from(companyChunk)
    .innerJoin(companyDocument, eq(companyChunk.documentId, companyDocument.id))
    .where(
      inArray(
        companyChunk.id,
        fused.map((item) => item.id),
      ),
    );
  const rowById = new Map(rows.map((row) => [row.chunkId, row]));

  const candidates: CompanyContextHit[] = fused.flatMap((item) => {
    const row = rowById.get(item.id);
    if (row === undefined) return [];
    return [
      {
        ...row,
        documentType: toCompanyDocumentType(row.documentType),
        fusedScore: item.fusedScore,
        rerankScore: null,
      },
    ];
  });

  try {
    const ranked = await rerankDocuments({
      query,
      documents: candidates.map(
        (hit) => `${hit.contextPrefix}\n\n${hit.content}`,
      ),
      topK: limit,
      stage: LlmCallStage.CompanyContextRerank,
    });
    // Already sorted by descending score, so position is the new ordering.
    const hits = ranked.flatMap((document) => {
      const hit = candidates[document.index];
      return hit === undefined ? [] : [{ ...hit, rerankScore: document.score }];
    });
    return { hits, isRerankApplied: true };
  } catch (error) {
    // A reranker outage degrades precision; it must not empty the search.
    if (!(error instanceof VoyageRequestError)) throw error;

    console.warn(
      `[company-context] Rerank unavailable, keeping fused order: ${error.message}`,
    );
    return { hits: candidates.slice(0, limit), isRerankApplied: false };
  }
}
