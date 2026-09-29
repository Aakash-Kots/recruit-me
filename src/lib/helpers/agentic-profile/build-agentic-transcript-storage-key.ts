import {
  AGENTIC_TRANSCRIPT_OFFSET_PAD_WIDTH,
  AGENTIC_TRANSCRIPT_STORAGE_PREFIX,
} from "@/lib/constants/agentic-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticSessionStorageLocation = {
  candidateProfileId: string;
  /** The session row id, never Claude's own session id, so no candidate-supplied string becomes a path segment. */
  sessionId: string;
};

type AgenticTranscriptStorageLocation = AgenticSessionStorageLocation & {
  /** The source byte offset the range starts at. */
  fromOffset: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The Storage folder holding every condensed range of one captured session. */
export function buildAgenticSessionStoragePrefix({
  candidateProfileId,
  sessionId,
}: AgenticSessionStorageLocation): string {
  return `${AGENTIC_TRANSCRIPT_STORAGE_PREFIX}/${candidateProfileId}/${sessionId}`;
}

// One object per range, keyed by its start offset: a redelivered range lands on
// the same key, and listing the folder returns the ranges in byte order.
/** The Storage key one condensed range of a captured session is written to. */
export function buildAgenticTranscriptStorageKey({
  fromOffset,
  ...session
}: AgenticTranscriptStorageLocation): string {
  const paddedOffset = String(fromOffset).padStart(
    AGENTIC_TRANSCRIPT_OFFSET_PAD_WIDTH,
    "0",
  );
  return `${buildAgenticSessionStoragePrefix(session)}/${paddedOffset}.jsonl`;
}
