import { CAPTURE_SNAPSHOT_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { CaptureEventKind } from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { toRedactedSnapshotPatch } from "@/lib/helpers/capture/to-redacted-snapshot-patch";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import type {
  CaptureSnapshotHook,
  HarnessSnapshotUpload,
  SnapshotWindowPayload,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToSnapshotCaptureEventInput = {
  upload: HarnessSnapshotUpload;
  /** The agent whose hook fired the snapshot, as detected from that hook. */
  provider: AgentProviderKind;
  receivedAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PATCH_CONTENT_TYPE = "text/x-diff";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Fields the firing hook does not carry are left off rather than stored empty.
function toSnapshotHook(
  event: HarnessSnapshotUpload["event"],
): CaptureSnapshotHook {
  const optionalFields = {
    prompt_id: event.prompt_id,
    agent_id: event.agent_id,
    tool_use_id: readStringField(event, "tool_use_id") ?? undefined,
    tool_name: readStringField(event, "tool_name") ?? undefined,
    cwd: event.cwd,
  };
  return {
    hook_event_name: event.hook_event_name,
    session_id: event.session_id,
    ...Object.fromEntries(
      Object.entries(optionalFields).filter(([, value]) => value !== undefined),
    ),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The checkout is the stream, so the seq names the session and the hook that
// fired: two sessions, or two tools in one prompt, can each see the same trees.
/** Turn one working-tree snapshot upload into a raw capture event with its redacted patch as the blob. */
export function toSnapshotCaptureEvent({
  upload,
  provider,
  receivedAt,
}: ToSnapshotCaptureEventInput): CaptureEventInput {
  const {
    event,
    patch,
    boundary,
    prevBoundary,
    tree,
    prevTree,
    headMoved,
    patchTruncated,
    ...gitContext
  } = upload;
  const hook = toSnapshotHook(event);
  const hookKey = hook.tool_use_id ?? hook.prompt_id ?? "";
  const redacted = toRedactedSnapshotPatch({
    patch,
    truncated: patchTruncated,
  });
  const payload: SnapshotWindowPayload = {
    ...gitContext,
    boundary,
    prevBoundary,
    tree,
    prevTree,
    headMoved,
    patchTruncated,
    patchParseFailed: redacted.parseFailed,
    provider,
    hook,
  };
  return {
    seq: `${boundary}:${event.session_id}:${hookKey}:${prevTree ?? ""}..${tree}`,
    kind: CaptureEventKind.SnapshotWindow,
    payloadVersion: CAPTURE_SNAPSHOT_PAYLOAD_VERSION,
    payload,
    blob:
      redacted.patch === null
        ? null
        : { body: redacted.patch, contentType: PATCH_CONTENT_TYPE },
    emitterOccurredAt: null,
    sentAt: null,
    receivedAt,
    occurredAt: receivedAt,
  };
}
