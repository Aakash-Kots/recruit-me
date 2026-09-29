import { companyChunk } from "@/server/db/schema";
import { embedChunkContents } from "@/server/services/chunks/embed-chunk-contents";
import { storeChunkEmbeddings } from "@/server/services/chunks/store-chunk-embeddings";
import { findCompanyChunkContents } from "@/server/services/company-context/find-company-chunk-contents";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EmbedCompanyChunkBatchActivityInput = {
  chunkIds: string[];
};

type EmbedCompanyChunkBatchActivityResult = {
  embeddedCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Embed one batch of company chunks and attach the vectors to their rows. */
export async function executeEmbedCompanyChunkBatchActivity(
  input: EmbedCompanyChunkBatchActivityInput,
): Promise<EmbedCompanyChunkBatchActivityResult> {
  try {
    const contents = await findCompanyChunkContents({
      chunkIds: input.chunkIds,
    });
    if (contents.length === 0) return { embeddedCount: 0 };

    const embeddings = await embedChunkContents(contents);
    const embeddedCount = await storeChunkEmbeddings({
      table: companyChunk,
      embeddings,
    });

    return { embeddedCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
