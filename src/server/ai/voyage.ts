import { env } from "@/env";
import {
  CHUNK_EMBEDDING_DIMENSIONS,
  VOYAGE_INDEX_MODEL,
  VOYAGE_QUERY_MODEL,
} from "@/lib/constants/chunks";
import { VOYAGE_RERANK_MODEL } from "@/lib/constants/search";
import { LlmCallStage, VoyageInputType } from "@/lib/enums/ai";
import { VoyageRequestError } from "@/lib/errors/ai";
import type { RerankedDocument } from "@/lib/types/ai";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VoyageRequestInput = {
  path: string;
  body: Record<string, unknown>;
};

// Optional so a response shape change degrades to an unrecorded call rather
// than throwing on the call it was only meant to measure.
type VoyageUsage = {
  usage?: { total_tokens?: number };
};

type VoyageEmbeddingResponse = VoyageUsage & {
  data: { index: number; embedding: number[] }[];
};

type EmbedDocumentsInput = {
  texts: string[];
};

type EmbedQueryInput = {
  text: string;
};

type VoyageRerankResponse = VoyageUsage & {
  data: { index: number; relevance_score: number }[];
};

type RerankDocumentsInput = {
  query: string;
  documents: string[];
  /** Omit to score every document; the reranker truncates the response when set. */
  topK?: number;
  // Two call sites that mean different things: ranking candidates, and matching a
  // recruiter's assertion against stored claims. One search can do both.
  /** Which pipeline stage this rerank is for, so its spend is attributable. */
  stage: LlmCallStage;
};

type RecordVoyageUsageInput = {
  stage: LlmCallStage;
  modelId: string;
  response: VoyageUsage;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VOYAGE_API_BASE_URL = "https://api.voyageai.com/v1";

const VOYAGE_EMBEDDINGS_PATH = "/embeddings";

const VOYAGE_RERANK_PATH = "/rerank";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Cost is null rather than zero: Voyage reports none, and writing zero would
// assert the free tier as something the response confirmed rather than
// something we believe about the account. Embedding and reranking generate no
// completion, so that half is a genuine zero.
/** Record one Voyage call against the usage ledger. */
async function recordVoyageUsage(input: RecordVoyageUsageInput): Promise<void> {
  await recordLlmUsage({
    stage: input.stage,
    modelId: input.modelId,
    providerSlug: null,
    promptTokens: input.response.usage?.total_tokens ?? 0,
    completionTokens: 0,
    cachedPromptTokens: null,
    cacheWriteTokens: null,
    costNanoUsd: null,
  });
}

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// Voyage publishes no TypeScript SDK, so this is the one place the base URL,
// auth header, and error typing live. Embed and rerank callers build on it.
/** Send an authenticated POST to the Voyage API, throwing a typed error on failure. */
export async function voyageRequest<TResponse>(
  input: VoyageRequestInput,
): Promise<TResponse> {
  const response = await fetch(`${VOYAGE_API_BASE_URL}${input.path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.VOYAGE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input.body),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new VoyageRequestError(
      `Voyage ${input.path} returned ${response.status}: ${detail}`,
      response.status,
    );
  }

  return (await response.json()) as TResponse;
}

// Documents and queries are embedded with different input_type values, and mixing
// them measurably degrades retrieval. Two functions rather than one flag, so a
// caller cannot get it wrong.
/** Embed texts for indexing, returning one vector per input in the input's order. */
export async function embedDocuments(
  input: EmbedDocumentsInput,
): Promise<number[][]> {
  const response = await voyageRequest<VoyageEmbeddingResponse>({
    path: VOYAGE_EMBEDDINGS_PATH,
    body: {
      model: VOYAGE_INDEX_MODEL,
      input: input.texts,
      input_type: VoyageInputType.Document,
      // Pinned even though it is today's default, so a changed default cannot
      // start returning vectors the column rejects.
      output_dimension: CHUNK_EMBEDDING_DIMENSIONS,
    },
  });

  await recordVoyageUsage({
    stage: LlmCallStage.ChunkEmbedding,
    modelId: VOYAGE_INDEX_MODEL,
    response,
  });

  // Voyage reports an index precisely because response order is not guaranteed.
  // Trusting position instead would attach every vector to the wrong chunk, which
  // no error would ever surface — only permanently wrong search results.
  const byIndex = new Map(
    response.data.map((item) => [item.index, item.embedding]),
  );

  return input.texts.map((_, index) => {
    const embedding = byIndex.get(index);
    if (embedding === undefined) {
      throw new VoyageRequestError(
        `Voyage returned no embedding for input ${index} of ${input.texts.length}`,
      );
    }
    return embedding;
  });
}

/** Embed one search query, in the same space as the stored document vectors. */
export async function embedQuery(input: EmbedQueryInput): Promise<number[]> {
  const response = await voyageRequest<VoyageEmbeddingResponse>({
    path: VOYAGE_EMBEDDINGS_PATH,
    body: {
      model: VOYAGE_QUERY_MODEL,
      input: [input.text],
      input_type: VoyageInputType.Query,
      output_dimension: CHUNK_EMBEDDING_DIMENSIONS,
    },
  });

  await recordVoyageUsage({
    stage: LlmCallStage.QueryEmbedding,
    modelId: VOYAGE_QUERY_MODEL,
    response,
  });

  const embedding = response.data[0]?.embedding;
  if (embedding === undefined) {
    throw new VoyageRequestError("Voyage returned no embedding for the query");
  }

  return embedding;
}

/**
 * Score documents against a query with a cross-encoder, best first. Unlike
 * embedding, the query and the document are read together, which is what buys
 * the precision — and what makes it far too slow to run over a whole corpus.
 */
export async function rerankDocuments(
  input: RerankDocumentsInput,
): Promise<RerankedDocument[]> {
  // Voyage rejects an empty documents array, and there is nothing to order.
  if (input.documents.length === 0) return [];

  const response = await voyageRequest<VoyageRerankResponse>({
    path: VOYAGE_RERANK_PATH,
    body: {
      model: VOYAGE_RERANK_MODEL,
      query: input.query,
      documents: input.documents,
      // Documents are already assembled to fit; pinned so a changed default
      // cannot start rejecting a long one instead of trimming it.
      truncation: true,
      return_documents: false,
      ...(input.topK === undefined ? {} : { top_k: input.topK }),
    },
  });

  await recordVoyageUsage({
    stage: input.stage,
    modelId: VOYAGE_RERANK_MODEL,
    response,
  });

  // Deliberately unlike embedDocuments, which asserts every input came back:
  // top_k truncates the response by design, so a missing index means the
  // document was cut rather than lost, and asserting would throw on every call.
  // The response arrives sorted by descending score, and that order is kept.
  return response.data.flatMap((item) => {
    const document = input.documents[item.index];
    if (document === undefined) return [];
    return [
      {
        index: item.index,
        // Voyage's examples are all within 0..1 but the range is not documented,
        // so this is a guard rather than a conversion. Min-max normalising
        // instead would make the best of a bad set score a perfect 1.0.
        score: Math.min(1, Math.max(0, item.relevance_score)),
      },
    ];
  });
}
