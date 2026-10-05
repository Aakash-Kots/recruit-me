import { and, eq, inArray } from "drizzle-orm";
import { CAPTURE_BODY_LOAD_BATCH_SIZE } from "@/lib/constants/capture";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import type { CaptureBodyContents } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureBody } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCaptureBodiesInput = {
  scopeId: string;
  sha256s: readonly string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A named body is written before the row naming it, so a missing one is a
// broken scope, never a race.
/** Load a scope's capture bodies by sha256, throwing when any is missing. */
export async function loadCaptureBodies({
  scopeId,
  sha256s,
  database = db,
}: LoadCaptureBodiesInput): Promise<CaptureBodyContents> {
  const uniqueSha256s = [...new Set(sha256s)];
  const batches = await Promise.all(
    splitIntoBatches(uniqueSha256s, CAPTURE_BODY_LOAD_BATCH_SIZE).map((batch) =>
      database
        .select({ sha256: captureBody.sha256, content: captureBody.content })
        .from(captureBody)
        .where(
          and(
            eq(captureBody.scopeId, scopeId),
            inArray(captureBody.sha256, batch),
          ),
        ),
    ),
  );
  const bodies = new Map(
    batches.flat().map(({ sha256, content }) => [sha256, content]),
  );
  if (bodies.size !== uniqueSha256s.length) {
    throw new CaptureBodyMissingError();
  }
  return bodies;
}
