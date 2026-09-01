import type { ChunkContent, ChunkEmbedding } from "@/lib/types/chunks";
import { embedDocuments } from "@/server/ai/voyage";
import { findChunkContents } from "@/server/services/chunks/find-chunk-contents";
import { storeChunkEmbeddings } from "@/server/services/chunks/store-chunk-embeddings";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EmbedChunkBatchActivityInput = {
  chunkIds: string[];
};

type EmbedChunkBatchActivityResult = {
  embeddedCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Halving rather than retrying item by item: one bad input is isolated in log(n)
// requests instead of n. A single-item failure has nothing left to narrow, so it
// throws and the step retries.
async function embedSplittingOnFailure(
  contents: ChunkContent[],
): Promise<ChunkEmbedding[]> {
  try {
    const embeddings = await embedDocuments({
      texts: contents.map((chunk) => chunk.content),
    });
    return contents.flatMap((chunk, index) => {
      const embedding = embeddings[index];
      return embedding ? [{ chunkId: chunk.id, embedding }] : [];
    });
  } catch (error) {
    if (contents.length === 1) throw error;

    const middle = Math.floor(contents.length / 2);
    const head = await embedSplittingOnFailure(contents.slice(0, middle));
    const tail = await embedSplittingOnFailure(contents.slice(middle));
    return [...head, ...tail];
  }
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Embed one batch of chunks and attach the vectors to their rows. */
export async function executeEmbedChunkBatchActivity(
  input: EmbedChunkBatchActivityInput,
): Promise<EmbedChunkBatchActivityResult> {
  try {
    const contents = await findChunkContents({ chunkIds: input.chunkIds });
    if (contents.length === 0) return { embeddedCount: 0 };

    const embeddings = await embedSplittingOnFailure(contents);
    const embeddedCount = await storeChunkEmbeddings({ embeddings });

    return { embeddedCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
