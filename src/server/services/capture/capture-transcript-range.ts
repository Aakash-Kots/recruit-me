import { CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS } from "@/lib/constants/capture";
import { HARNESS_TRANSCRIPT_RANGE_MAX_BYTES } from "@/lib/constants/harness";
import { CaptureScopeKind, CaptureSource } from "@/lib/enums/capture";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { readClaudeTranscriptLines } from "@/lib/helpers/capture/read-claude-transcript-lines";
import { toTranscriptCaptureEvents } from "@/lib/helpers/capture/to-transcript-capture-events";
import type { HarnessTranscriptUpload } from "@/lib/schemas";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import { appendCaptureEvents } from "@/server/services/capture/append-capture-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureTranscriptRangeInput = {
  harness: Pick<
    AuthenticatedHarness,
    "scopeId" | "disclosureVersion" | "scopeStartedAt"
  >;
  upload: HarnessTranscriptUpload;
  receivedAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NEWLINE_BYTE = 0x0a;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only whole lines are consumed, so the client re-sends a torn tail with the next
// range. A full range with no newline is one oversized line: it is consumed
// whole, parses as junk and is skipped, rather than wedging the offset forever.
/** Append the complete lines of one transcript range to its session's raw capture stream, returning the bytes consumed. */
export async function captureTranscriptRange({
  harness,
  upload,
  receivedAt,
}: CaptureTranscriptRangeInput): Promise<number> {
  if (
    !CAPTURE_TRANSCRIPT_DISCLOSURE_VERSIONS.includes(harness.disclosureVersion)
  ) {
    return upload.range.size;
  }
  const bytes = new Uint8Array(await upload.range.arrayBuffer());
  const lastNewline = bytes.lastIndexOf(NEWLINE_BYTE);
  const consumedBytes =
    lastNewline === -1
      ? bytes.length >= HARNESS_TRANSCRIPT_RANGE_MAX_BYTES
        ? bytes.length
        : 0
      : lastNewline + 1;
  const lines = new TextDecoder()
    .decode(bytes.subarray(0, consumedBytes))
    .split("\n")
    .filter((line) => line.length > 0);

  await appendCaptureEvents({
    scopeId: harness.scopeId,
    scopeKind: CaptureScopeKind.Assessment,
    source: CaptureSource.AgentTranscript,
    provider: AgentProviderKind.ClaudeCode,
    sourceKey: upload.sessionId,
    disclosureVersion: harness.disclosureVersion,
    events: toTranscriptCaptureEvents({
      entries: readClaudeTranscriptLines({ lines }),
      sentAt: new Date(upload.sentAt),
      receivedAt,
      scopeStartedAt: harness.scopeStartedAt,
    }),
  });
  return consumedBytes;
}
