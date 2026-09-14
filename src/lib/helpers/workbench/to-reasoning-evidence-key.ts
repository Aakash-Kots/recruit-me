import { ReasoningEvidenceKind } from "@/lib/enums/workbench";
import type { ReasoningEvidenceRef } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// One string form shared by the slice builder, the verifier, the stored node's
// citations, and the UI deep-links, so a key minted anywhere resolves everywhere.
/** The stable key for one evidence ref: `E:<eventId>`, `M:<sessionId>#<ordinal>`, or `C:<sha>`. */
export function toReasoningEvidenceKey(ref: ReasoningEvidenceRef): string {
  switch (ref.kind) {
    case ReasoningEvidenceKind.SessionEvent:
      return `E:${ref.eventId}`;
    case ReasoningEvidenceKind.AgentMessage:
      return `M:${ref.agentSessionId}#${ref.ordinal}`;
    case ReasoningEvidenceKind.Commit:
      return `C:${ref.sha}`;
  }
}

/** Parse an evidence key back into a ref, or null when it is malformed. */
export function parseReasoningEvidenceKey(
  key: string,
): ReasoningEvidenceRef | null {
  const separatorIndex = key.indexOf(":");
  if (separatorIndex === -1) return null;

  const prefix = key.slice(0, separatorIndex);
  const body = key.slice(separatorIndex + 1);
  if (body.length === 0) return null;

  if (prefix === "E") {
    return { kind: ReasoningEvidenceKind.SessionEvent, eventId: body };
  }
  if (prefix === "C") {
    return { kind: ReasoningEvidenceKind.Commit, sha: body };
  }
  if (prefix === "M") {
    // The ordinal is the tail after the final `#`; a session id never contains one.
    const hashIndex = body.lastIndexOf("#");
    if (hashIndex <= 0) return null;

    const agentSessionId = body.slice(0, hashIndex);
    const ordinalText = body.slice(hashIndex + 1);
    if (!/^\d+$/.test(ordinalText)) return null;

    return {
      kind: ReasoningEvidenceKind.AgentMessage,
      agentSessionId,
      ordinal: Number(ordinalText),
    };
  }

  return null;
}
