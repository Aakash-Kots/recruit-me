import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type {
  SessionRecordDigestEvent,
  StreamInputDigestInput,
} from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Payloads are left out: every large text is a body ref and every file text a
// manifest sha, so the hashes already name everything an L1 row was built from.
function toDigestLine(event: SessionRecordDigestEvent): string {
  const refs = Object.entries(event.bodyRefs)
    .map(([field, sha256]) => `${field}=${sha256}`)
    .toSorted();
  const files = event.files.map(
    ({ path, previousPath, beforeSha, afterSha }) =>
      `${path}:${previousPath ?? ""}:${beforeSha ?? ""}:${afterSha ?? ""}`,
  );
  return [event.id, ...refs, ...files].join(" ");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Hash one stream's events up to its projected watermark, in ingest order. */
export function toStreamInputDigest({
  events,
  projectedEventCount,
}: StreamInputDigestInput): Promise<string> {
  const lines = events
    .filter(({ ingestOrdinal }) => ingestOrdinal <= projectedEventCount)
    .toSorted((left, right) => left.ingestOrdinal - right.ingestOrdinal)
    .map(toDigestLine);
  return toSha256Hex(lines.join("\n"));
}
