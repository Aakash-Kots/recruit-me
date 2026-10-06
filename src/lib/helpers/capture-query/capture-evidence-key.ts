import { CAPTURE_EVIDENCE_KEY_PREFIXES } from "@/lib/constants/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { captureObservationIdSchema } from "@/lib/schemas";
import type { CaptureEvidenceRef } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KINDS = Object.values(CaptureEvidenceKeyKind);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Turns, spans and human actions share `E:`: a resolver looks the id up across all three.
/** The evidence key a capture row is cited by. */
export function toCaptureKey({ kind, id }: CaptureEvidenceRef): string {
  return `${CAPTURE_EVIDENCE_KEY_PREFIXES[kind]}${id}`;
}

// A retired `O:<n>.<n>` or `M:` key comes back null, as does a GitHub key
// (`C:`, `P:`, `T:`), which the GitHub resolver answers instead.
/** What a capture evidence key points at, or null when it isn't one. */
export function parseCaptureKey(key: string): CaptureEvidenceRef | null {
  const kind = KINDS.find((candidate) =>
    key.startsWith(CAPTURE_EVIDENCE_KEY_PREFIXES[candidate]),
  );
  if (kind === undefined) return null;
  const id = key.slice(CAPTURE_EVIDENCE_KEY_PREFIXES[kind].length);
  if (id.length === 0) return null;
  if (
    kind === CaptureEvidenceKeyKind.Observation &&
    !captureObservationIdSchema.safeParse(id).success
  ) {
    return null;
  }
  return { kind, id };
}
