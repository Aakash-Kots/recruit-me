import { profileChunk } from "@/server/db/schema";
import { embedChunkContents } from "@/server/services/chunks/embed-chunk-contents";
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
/* Activity */
// /////////////////////////////////////////////

/** Embed one batch of chunks and attach the vectors to their rows. */
export async function executeEmbedChunkBatchActivity(
  input: EmbedChunkBatchActivityInput,
): Promise<EmbedChunkBatchActivityResult> {
  try {
    const contents = await findChunkContents({ chunkIds: input.chunkIds });
    if (contents.length === 0) return { embeddedCount: 0 };

    const embeddings = await embedChunkContents(contents);
    const embeddedCount = await storeChunkEmbeddings({
      table: profileChunk,
      embeddings,
    });

    return { embeddedCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
