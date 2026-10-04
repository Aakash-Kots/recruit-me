import {
  CAPTURE_BLOB_CACHE_PREFIX,
  CAPTURE_BLOB_CACHE_TTL_SECONDS,
  CAPTURE_BLOB_FETCH_CONCURRENCY,
} from "@/lib/constants/capture";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import type { ProjectedCaptureEvent } from "@/lib/types/capture";
import { redis } from "@/server/redis";
import { downloadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadCaptureBlobsInput = {
  events: readonly Pick<ProjectedCaptureEvent, "id" | "blobKey">[];
};

type StoredCaptureBlob = {
  eventId: string;
  blobKey: string;
};

type CaptureBlobBody = {
  eventId: string;
  body: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A blob key is built from ids alone, so it is safe to name a Redis key with.
function toBlobCacheKey(blobKey: string): string {
  return `${CAPTURE_BLOB_CACHE_PREFIX}:${blobKey}`;
}

async function readCachedBodies(
  blobs: readonly StoredCaptureBlob[],
): Promise<(string | null)[]> {
  try {
    return await redis.mget(
      blobs.map(({ blobKey }) => toBlobCacheKey(blobKey)),
    );
  } catch {
    return blobs.map(() => null);
  }
}

// An unreadable blob is projected as unknown content rather than failing the
// run, and is not cached, so the next projection tries it again.
async function downloadBlobBody({
  eventId,
  blobKey,
}: StoredCaptureBlob): Promise<CaptureBlobBody[]> {
  try {
    const body = new TextDecoder().decode(await downloadObject(blobKey));
    await redis
      .set(toBlobCacheKey(blobKey), body, "EX", CAPTURE_BLOB_CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return [{ eventId, body }];
  } catch (error) {
    console.error(`[capture-blob-cache] Could not read ${blobKey}:`, error);
    return [];
  }
}

// /////////////////////////////////////////////
/* Cache */
// /////////////////////////////////////////////

// A blob never changes once written, so every projection after the first reads
// its bodies from Redis; a Redis outage only means downloading them again.
/** Read the blob bodies of a projection's events, keyed by event id. */
export async function readCaptureBlobs({
  events,
}: ReadCaptureBlobsInput): Promise<Record<string, string>> {
  const blobs = events.flatMap(({ id, blobKey }): StoredCaptureBlob[] =>
    blobKey === null ? [] : [{ eventId: id, blobKey }],
  );
  if (blobs.length === 0) return {};

  const cachedBodies = await readCachedBodies(blobs);
  const hits = blobs.flatMap(({ eventId }, index): CaptureBlobBody[] => {
    const body = cachedBodies[index];
    return typeof body === "string" ? [{ eventId, body }] : [];
  });
  const misses = blobs.filter(
    (_blob, index) => typeof cachedBodies[index] !== "string",
  );
  const downloaded = await splitIntoBatches(
    misses,
    CAPTURE_BLOB_FETCH_CONCURRENCY,
  ).reduce<Promise<CaptureBlobBody[]>>(
    async (previous, batch) => [
      ...(await previous),
      ...(await Promise.all(batch.map(downloadBlobBody))).flat(),
    ],
    Promise.resolve([]),
  );

  return Object.fromEntries(
    [...hits, ...downloaded].map(({ eventId, body }) => [eventId, body]),
  );
}
