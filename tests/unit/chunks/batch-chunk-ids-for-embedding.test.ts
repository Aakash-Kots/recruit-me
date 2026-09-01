import { describe, expect, test } from "vitest";
import { CHUNK_EMBED_BATCH_SIZE } from "@/lib/constants/chunks";
import { batchChunkIdsForEmbedding } from "@/lib/helpers/chunks/batch-chunk-ids-for-embedding";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildChunkIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `chunk-${index}`);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("batchChunkIdsForEmbedding", () => {
  test("no chunks produces no batches", () => {
    expect(batchChunkIdsForEmbedding([])).toEqual([]);
  });

  test("every batch is within the request's safe size", () => {
    const batches = batchChunkIdsForEmbedding(
      buildChunkIds(CHUNK_EMBED_BATCH_SIZE * 2 + 7),
    );

    expect(
      batches.every((batch) => batch.length <= CHUNK_EMBED_BATCH_SIZE),
    ).toBe(true);
  });

  test("no chunk is dropped or duplicated", () => {
    const chunkIds = buildChunkIds(CHUNK_EMBED_BATCH_SIZE * 2 + 7);

    expect(batchChunkIdsForEmbedding(chunkIds).flat()).toEqual(chunkIds);
  });

  test("a partial final batch is kept rather than padded", () => {
    const batches = batchChunkIdsForEmbedding(
      buildChunkIds(CHUNK_EMBED_BATCH_SIZE + 1),
    );

    expect(batches).toHaveLength(2);
    expect(batches.at(-1)).toHaveLength(1);
  });

  test("an exact multiple produces no trailing empty batch", () => {
    const batches = batchChunkIdsForEmbedding(
      buildChunkIds(CHUNK_EMBED_BATCH_SIZE * 3),
    );

    expect(batches).toHaveLength(3);
    expect(batches.some((batch) => batch.length === 0)).toBe(false);
  });

  test("ordering is preserved, since step ids derive from it", () => {
    const batches = batchChunkIdsForEmbedding(
      buildChunkIds(CHUNK_EMBED_BATCH_SIZE + 5),
    );

    expect(batches.at(0)?.at(0)).toBe("chunk-0");
    expect(batches.at(-1)?.at(-1)).toBe(`chunk-${CHUNK_EMBED_BATCH_SIZE + 4}`);
  });
});
