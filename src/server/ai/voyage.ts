import { env } from "@/env";
import {
  CHUNK_EMBEDDING_DIMENSIONS,
  VOYAGE_INDEX_MODEL,
  VOYAGE_QUERY_MODEL,
} from "@/lib/constants/chunks";
import { VoyageInputType } from "@/lib/enums/ai";
import { VoyageRequestError } from "@/lib/errors/ai";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VoyageRequestInput = {
  path: string;
  body: Record<string, unknown>;
};

type VoyageEmbeddingResponse = {
  data: { index: number; embedding: number[] }[];
};

type EmbedDocumentsInput = {
  texts: string[];
};

type EmbedQueryInput = {
  text: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VOYAGE_API_BASE_URL = "https://api.voyageai.com/v1";

const VOYAGE_EMBEDDINGS_PATH = "/embeddings";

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

  const embedding = response.data[0]?.embedding;
  if (embedding === undefined) {
    throw new VoyageRequestError("Voyage returned no embedding for the query");
  }

  return embedding;
}
