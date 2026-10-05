import { AGENT_PROVIDER_LABELS } from "@/lib/constants/workbench";
import { CaptureSource } from "@/lib/enums/capture";
import type { CaptureStreamView } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Long enough to tell a scope's few sessions or checkouts apart at a glance.
const SOURCE_KEY_PREVIEW_CHARS = 8;

const SOURCE_KEY_NOUNS: Record<CaptureSource, string> = {
  [CaptureSource.AgentHooks]: "session",
  [CaptureSource.WorkingTreeSnapshot]: "checkout",
  [CaptureSource.AgentTranscript]: "transcript",
  [CaptureSource.EditorExtension]: "editor",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A short name for a capture stream: its agent, if any, and what its key identifies. */
export function toCaptureStreamLabel(
  stream: Pick<CaptureStreamView, "source" | "provider" | "sourceKey">,
): string {
  const key = `${SOURCE_KEY_NOUNS[stream.source]} ${stream.sourceKey?.slice(0, SOURCE_KEY_PREVIEW_CHARS) ?? "—"}`;
  return stream.provider === null
    ? key
    : `${AGENT_PROVIDER_LABELS[stream.provider]} ${key}`;
}
