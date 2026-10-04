import {
  CAPTURE_EVENT_NAMESPACE,
  CAPTURE_STORAGE_PREFIX,
  CAPTURE_STREAM_NAMESPACE,
} from "@/lib/constants/capture";
import type { CaptureSource } from "@/lib/enums/capture";
import { toUuidV5 } from "@/lib/helpers/common/to-uuid-v5";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCaptureStreamIdInput = {
  scopeId: string;
  source: CaptureSource;
  sourceKey: string | null;
};

type ToCaptureEventIdInput = {
  streamId: string;
  seq: string;
};

type ToCaptureRowIdInput = {
  namespace: string;
  /** What makes the row what it is, in a fixed order; null parts join as empty. */
  parts: readonly (string | null)[];
};

type ToCaptureBlobKeyInput = {
  scopeId: string;
  streamId: string;
  eventId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Derived, not looked up, so every writer of a stream agrees on its id without
// a read, and the unique key on the same three columns can never disagree.
/** The deterministic id of a scope's stream for one source and source key. */
export function toCaptureStreamId({
  scopeId,
  source,
  sourceKey,
}: ToCaptureStreamIdInput): Promise<string> {
  return toUuidV5({
    namespace: CAPTURE_STREAM_NAMESPACE,
    name: `${scopeId}|${source}|${sourceKey ?? ""}`,
  });
}

/** The deterministic id of an event, so a redelivery derives the one it already has. */
export function toCaptureEventId({
  streamId,
  seq,
}: ToCaptureEventIdInput): Promise<string> {
  return toUuidV5({
    namespace: CAPTURE_EVENT_NAMESPACE,
    name: `${streamId}|${seq}`,
  });
}

// Each projector file names its table's namespace and the parts that make a
// row what it is, so a rerun over the same events derives the same ids.
/** The deterministic id of one projected L1 row or live annotation. */
export function toCaptureRowId({
  namespace,
  parts,
}: ToCaptureRowIdInput): Promise<string> {
  return toUuidV5({
    namespace,
    name: parts.map((part) => part ?? "").join("|"),
  });
}

// Scope first, so the orphan sweep finds a deleted scope's blobs by one prefix.
/** The Storage key an event's blob is uploaded under. */
export function toCaptureBlobKey({
  scopeId,
  streamId,
  eventId,
}: ToCaptureBlobKeyInput): string {
  return `${CAPTURE_STORAGE_PREFIX}/${scopeId}/${streamId}/${eventId}`;
}
