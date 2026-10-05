import { CAPTURE_SNAPSHOT_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { CaptureEventKind } from "@/lib/enums/capture";
import { SnapshotBoundary } from "@/lib/enums/harness";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import type {
  CaptureSnapshotHook,
  HarnessSnapshotUpload,
  SnapshotWindowPayload,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import type { ParsedSnapshotManifest } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToSnapshotCaptureEventInput = {
  upload: HarnessSnapshotUpload;
  /** The upload's manifest, parsed. */
  manifest: ParsedSnapshotManifest;
  /** The agent whose hook fired the snapshot, as detected from that hook. */
  provider: AgentProviderKind;
  receivedAt: Date;
};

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
/** Turn one working-tree snapshot upload into a raw capture event naming the file versions it changed. */
export function toSnapshotCaptureEvent({
  upload,
  manifest,
  provider,
  receivedAt,
}: ToSnapshotCaptureEventInput): CaptureEventInput {
  const {
    event,
    manifest: _manifest,
    blob: _blobs,
    boundary,
    openedByBoundary,
    openedBySessionId,
    openedByHookKey,
    tree,
    prevTree,
    headMoved,
    filesTruncated,
    ...gitContext
  } = upload;
  const hook = toSnapshotHook(event);
  const hookKey = hook.tool_use_id ?? hook.prompt_id ?? "";
  const payload: SnapshotWindowPayload = {
    ...gitContext,
    boundary,
    openedBy:
      openedByBoundary === SnapshotBoundary.None
        ? null
        : {
            boundary: openedByBoundary,
            sessionId: openedBySessionId ?? null,
            hookKey: openedByHookKey ?? null,
          },
    tree,
    prevTree,
    headMoved,
    files: manifest.files,
    filesTruncated: filesTruncated || manifest.isTruncated,
    provider,
    hook,
  };
  return {
    seq: `${boundary}:${event.session_id}:${hookKey}:${prevTree ?? ""}..${tree}`,
    kind: CaptureEventKind.SnapshotWindow,
    payloadVersion: CAPTURE_SNAPSHOT_PAYLOAD_VERSION,
    payload,
    bodies: {},
    emitterOccurredAt: null,
    sentAt: null,
    receivedAt,
    occurredAt: receivedAt,
  };
}
