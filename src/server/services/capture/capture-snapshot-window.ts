import { CAPTURE_SHELL_DIFF_DISCLOSURE_VERSIONS } from "@/lib/constants/capture";
import { CaptureScopeKind, CaptureSource } from "@/lib/enums/capture";
import { SnapshotBoundary } from "@/lib/enums/harness";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { readSnapshotFileVersions } from "@/lib/helpers/capture/read-snapshot-file-versions";
import { toSnapshotCaptureEvent } from "@/lib/helpers/capture/to-snapshot-capture-event";
import { parseSnapshotManifest } from "@/lib/helpers/harness/parse-snapshot-manifest";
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
/* Constants */
// /////////////////////////////////////////////

// Only a candidate told their every shell command is diffed has these windows kept.
const TOOL_BOUNDARIES: ReadonlySet<SnapshotBoundary> = new Set([
  SnapshotBoundary.ToolPre,
  SnapshotBoundary.ToolPost,
]);

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The checkout is the stream: every session in it diffs the same tree, so their
// windows share one stream and no single agent owns it.
/** Append one working-tree snapshot window and its file versions to its checkout's raw capture stream. */
export async function captureSnapshotWindow({
  harness,
  upload,
  provider,
  receivedAt,
}: CaptureSnapshotWindowInput): Promise<void> {
  if (
    TOOL_BOUNDARIES.has(upload.boundary) &&
    !CAPTURE_SHELL_DIFF_DISCLOSURE_VERSIONS.includes(harness.disclosureVersion)
  ) {
    return;
  }
  const manifest = parseSnapshotManifest(
    upload.headMoved || upload.manifest === undefined
      ? ""
      : await upload.manifest.text(),
  );
  const fileVersions = await readSnapshotFileVersions({
    files: manifest.files,
    blobs: upload.blob,
  });
  await appendCaptureEvents({
    scopeId: harness.scopeId,
    scopeKind: CaptureScopeKind.Assessment,
    source: CaptureSource.WorkingTreeSnapshot,
    provider: null,
    sourceKey: upload.worktreeKey,
    disclosureVersion: harness.disclosureVersion,
    events: [
      toSnapshotCaptureEvent({ upload, manifest, provider, receivedAt }),
    ],
    fileVersions,
  });
}
