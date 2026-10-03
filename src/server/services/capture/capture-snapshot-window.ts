import { CaptureScopeKind, CaptureSource } from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { toSnapshotCaptureEvent } from "@/lib/helpers/capture/to-snapshot-capture-event";
import type { HarnessSnapshotUpload } from "@/lib/schemas";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import { appendCaptureEvents } from "@/server/services/capture/append-capture-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureSnapshotWindowInput = {
  harness: Pick<AuthenticatedHarness, "scopeId" | "disclosureVersion">;
  upload: HarnessSnapshotUpload;
  /** The agent whose hook fired the snapshot, kept on the event, not the stream. */
  provider: AgentProviderKind;
  receivedAt: Date;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The checkout is the stream: every session working in it diffs the same tree,
// so their windows share one stream and no single agent owns it.
/** Append one working-tree snapshot window to its checkout's raw capture stream. */
export async function captureSnapshotWindow({
  harness,
  upload,
  provider,
  receivedAt,
}: CaptureSnapshotWindowInput): Promise<void> {
  await appendCaptureEvents({
    scopeId: harness.scopeId,
    scopeKind: CaptureScopeKind.Assessment,
    source: CaptureSource.WorkingTreeSnapshot,
    provider: null,
    sourceKey: upload.worktreeKey,
    disclosureVersion: harness.disclosureVersion,
    events: [toSnapshotCaptureEvent({ upload, provider, receivedAt })],
  });
}
