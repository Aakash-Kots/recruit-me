import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureBodyField,
  CaptureCapability,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { SnapshotBoundary } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { readSnapshotFileVersions } from "@/lib/helpers/capture/read-snapshot-file-versions";
import { toCaptureBody } from "@/lib/helpers/capture/to-capture-body";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toExtensionCaptureEvent } from "@/lib/helpers/capture/to-extension-capture-event";
import { toHookCaptureEvent } from "@/lib/helpers/capture/to-hook-capture-event";
import { toSnapshotCaptureEvent } from "@/lib/helpers/capture/to-snapshot-capture-event";
import { projectAgentSessions } from "@/lib/helpers/capture-projector/project-agent-sessions";
import { projectSpans } from "@/lib/helpers/capture-projector/project-spans";
import { projectTurns } from "@/lib/helpers/capture-projector/project-turns";
import { parseSnapshotManifest } from "@/lib/helpers/harness/parse-snapshot-manifest";
import { toGitBlobSha } from "@/lib/helpers/harness/to-git-blob-sha";
import {
  type CaptureBodyRefs,
  type ClaudeHookEvent,
  captureHookPayloadSchema,
  extensionCapturePayloadSchema,
  type HarnessExtensionEvent,
  harnessSnapshotUploadSchema,
  snapshotWindowPayloadSchema,
} from "@/lib/schemas";
import type {
  AgentSpanRow,
  CaptureBody,
  CaptureBodyContents,
  CaptureEventBodies,
  CaptureFileContents,
  CaptureFileVersionInput,
  ProjectedAgentSessions,
  ProjectedAgentTurns,
  ProjectedCaptureEvent,
  ProjectedCaptureStream,
  ProjectedHookEvent,
  ProjectedRecording,
  ProjectedRepositoryCommit,
  ProjectedSnapshotEvent,
  ProjectScopeInput,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One hook delivery in a scenario, at its offset from the scenario start. */
export type HookStep = {
  event: ClaudeHookEvent;
  atMs: number;
  blocked?: boolean;
};

/** Everything the projector core derives from one scenario's hooks. */
export type ProjectedHooks = {
  streams: ProjectedCaptureStream[];
  events: ProjectedHookEvent[];
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  spans: AgentSpanRow[];
  /** Every body the events name, by sha256, as the load returns them. */
  bodies: CaptureBodyContents;
};

/** One file a snapshot window changed: its text at each end, null where it didn't exist. */
export type SnapshotFileStep = {
  path: string;
  previousPath?: string;
  before: string | null;
  after: string | null;
  /** False when the upload skipped the file's versions, so their text is unknown. */
  isUploaded?: boolean;
};

/** One working-tree snapshot upload in a scenario, fired by `hook` and received at its offset. */
export type SnapshotStep = {
  hook: ClaudeHookEvent;
  boundary: SnapshotBoundary.Prompt | SnapshotBoundary.Stop;
  prevBoundary?: SnapshotBoundary;
  tree: string;
  prevTree?: string;
  files?: readonly SnapshotFileStep[];
  headMoved?: boolean;
  worktreeKey?: string;
  atMs: number;
};

/** A scenario's snapshot events as L0 stores them, and the file texts they name by git sha. */
export type CapturedSnapshots = {
  snapshots: ProjectedSnapshotEvent[];
  fileContents: CaptureFileContents;
};

/** One editor extension event in a scenario, stamped, sent and received at its offset. */
export type ExtensionStep = {
  event: HarnessExtensionEvent;
  atMs: number;
};

/** A whole scope's capture in a scenario: its hooks, snapshots, editor events and external inputs. */
export type ScopeScenario = {
  hooks: readonly HookStep[];
  snapshots?: readonly SnapshotStep[];
  extension?: readonly ExtensionStep[];
  /** When the scope closed, or open while unset. */
  endedAtMs?: number;
  recording?: ProjectedRecording;
  commits?: ProjectedRepositoryCommit[];
};

// One captured hook with the bodies ingest would write beside it.
type CapturedHook = {
  event: ProjectedHookEvent;
  bodies: CaptureBody[];
};

// One captured snapshot window, as L0 stores it and as the chain reads it.
type CapturedSnapshot = {
  event: ProjectedCaptureEvent;
  snapshot: ProjectedSnapshotEvent;
  bodies: CaptureBody[];
  fileVersions: CaptureFileVersionInput[];
};

// A window's raw manifest and the versions its upload carried.
type SnapshotUploadFiles = {
  manifest: string;
  blobs: File[];
};

// An event's bodies hashed the way ingest stores them, and the refs naming them.
type CapturedBodies = {
  bodyRefs: CaptureBodyRefs;
  bodies: CaptureBody[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The scope every scenario projects into. */
export const TEST_SCOPE_ID = "2b0c4f5e-8d7a-4a1b-9c3e-5f6a7b8c9d0e";

const SCENARIO_START_MS = Date.parse("2026-10-04T10:00:00.000Z");

/** The checkout every snapshot step lands in unless it names another. */
export const TEST_WORKTREE_KEY = "f".repeat(64);

const NULL_SHA = "0".repeat(40);

const FILE_MODE = "100644";

const ABSENT_MODE = "000000";

const EMPTY_RECORDING: ProjectedRecording = {
  takes: [],
  segments: [],
  stampedGaps: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The instant a step at the given offset lands. */
export function atOffset(atMs: number): Date {
  return new Date(SCENARIO_START_MS + atMs);
}

/** The `agent_hooks` stream a Claude session's hooks land on. */
export async function toHookStream(
  sessionId: string,
): Promise<ProjectedCaptureStream> {
  return {
    id: await toCaptureStreamId({
      scopeId: TEST_SCOPE_ID,
      source: CaptureSource.AgentHooks,
      sourceKey: sessionId,
    }),
    source: CaptureSource.AgentHooks,
    provider: AgentProviderKind.ClaudeCode,
    sourceKey: sessionId,
    capabilities: Object.values(CaptureCapability),
  };
}

// The scope's one editor extension stream.
async function toExtensionStream(): Promise<ProjectedCaptureStream> {
  return {
    id: await toCaptureStreamId({
      scopeId: TEST_SCOPE_ID,
      source: CaptureSource.EditorExtension,
      sourceKey: null,
    }),
    source: CaptureSource.EditorExtension,
    provider: null,
    sourceKey: null,
    capabilities: Object.values(CaptureCapability),
  };
}

async function toCapturedBodies(
  bodies: CaptureEventBodies,
): Promise<CapturedBodies> {
  const fieldBodies = await Promise.all(
    Object.values(CaptureBodyField).flatMap((field) => {
      const text = bodies[field];
      return text === undefined
        ? []
        : [toCaptureBody(text).then((body) => ({ field, body }))];
    }),
  );
  return {
    bodyRefs: Object.fromEntries(
      fieldBodies.map(({ field, body }) => [field, body.sha256]),
    ),
    bodies: fieldBodies.map(({ body }) => body),
  };
}

function toBodyContents(
  captured: readonly Pick<CapturedBodies, "bodies">[],
): CaptureBodyContents {
  return new Map(
    captured.flatMap(({ bodies }) =>
      bodies.map((body) => [body.sha256, body.content] as const),
    ),
  );
}

function toFileContents(
  captured: readonly CapturedSnapshot[],
): CaptureFileContents {
  return new Map(
    captured.flatMap(({ fileVersions }) =>
      fileVersions.map(
        (version) =>
          [
            version.gitSha,
            "content" in version ? version.content : null,
          ] as const,
      ),
    ),
  );
}

async function toBlob(text: string | null): Promise<File | null> {
  if (text === null) return null;
  const bytes = new TextEncoder().encode(text);
  return new File([bytes], await toGitBlobSha(bytes));
}

// Written the way `git diff-tree -r -z -M --raw --no-abbrev` prints each file.
async function toSnapshotUploadFiles(
  files: readonly SnapshotFileStep[],
): Promise<SnapshotUploadFiles> {
  const records = await Promise.all(
    files.map(async (file) => {
      const [before, after] = await Promise.all([
        toBlob(file.before),
        toBlob(file.after),
      ]);
      const status =
        file.previousPath !== undefined
          ? `R100\0${file.previousPath}`
          : before === null
            ? "A"
            : after === null
              ? "D"
              : "M";
      return {
        record: `:${before ? FILE_MODE : ABSENT_MODE} ${after ? FILE_MODE : ABSENT_MODE} ${before?.name ?? NULL_SHA} ${after?.name ?? NULL_SHA} ${status}\0${file.path}\0`,
        blobs:
          file.isUploaded === false
            ? []
            : [before, after].filter((blob): blob is File => blob !== null),
      };
    }),
  );
  return {
    manifest: records.map(({ record }) => record).join(""),
    blobs: records.flatMap(({ blobs }) => blobs),
  };
}

function toSnapshotStreamId(worktreeKey: string): Promise<string> {
  return toCaptureStreamId({
    scopeId: TEST_SCOPE_ID,
    source: CaptureSource.WorkingTreeSnapshot,
    sourceKey: worktreeKey,
  });
}

// Captured the way the hook route writes L0, then round-tripped through JSON as
// jsonb stores it, sorted by (occurred_at, id) as the projector expects.
async function toCapturedHooks(
  steps: readonly HookStep[],
): Promise<CapturedHook[]> {
  const captured = await Promise.all(
    steps.map(async ({ event, atMs, blocked = false }) => {
      const input = await toHookCaptureEvent({
        event,
        disclosureVersion: AssessmentDisclosureVersion.V8,
        receivedAt: atOffset(atMs),
        blocked,
      });
      if (input === null) throw new Error("expected the hook to be captured");
      const stream = await toHookStream(event.session_id);
      const { bodyRefs, bodies } = await toCapturedBodies(input.bodies);
      return {
        event: {
          id: await toCaptureEventId({ streamId: stream.id, seq: input.seq }),
          streamId: stream.id,
          seq: input.seq,
          kind: input.kind,
          payload: captureHookPayloadSchema.parse(
            JSON.parse(JSON.stringify(input.payload)),
          ),
          bodyRefs,
          occurredAt: input.occurredAt,
        },
        bodies,
      };
    }),
  );
  return captured.toSorted(
    (left, right) =>
      left.event.occurredAt.getTime() - right.event.occurredAt.getTime() ||
      (left.event.id < right.event.id ? -1 : 1),
  );
}

/** Turn hook steps into the L0 events the projector reads. */
export async function toProjectedHookEvents(
  steps: readonly HookStep[],
): Promise<ProjectedHookEvent[]> {
  return (await toCapturedHooks(steps)).map(({ event }) => event);
}

/** Run sessions, turns and spans over a scenario's hooks, keeping their bodies. */
export async function projectHooks(
  steps: readonly HookStep[],
): Promise<ProjectedHooks> {
  const captured = await toCapturedHooks(steps);
  const events = captured.map(({ event }) => event);
  const bodies = toBodyContents(captured);
  const streams = await Promise.all(
    [...new Set(steps.map(({ event }) => event.session_id))].map(toHookStream),
  );
  const sessions = await projectAgentSessions({
    scopeId: TEST_SCOPE_ID,
    streams,
    events,
  });
  const turns = await projectTurns({
    scopeId: TEST_SCOPE_ID,
    events,
    bodies,
    sessions,
  });
  const spans = await projectSpans({
    scopeId: TEST_SCOPE_ID,
    events,
    bodies,
    sessions,
    turns,
  });
  return { streams, events, sessions, turns, spans, bodies };
}

// Parsed through the upload schema and manifest parser as the multipart route
// does, captured, then round-tripped through JSON as jsonb stores the payload.
async function captureSnapshotSteps(
  steps: readonly SnapshotStep[],
): Promise<CapturedSnapshot[]> {
  return Promise.all(
    steps.map(async (step) => {
      const worktreeKey = step.worktreeKey ?? TEST_WORKTREE_KEY;
      const uploadFiles = await toSnapshotUploadFiles(step.files ?? []);
      const upload = harnessSnapshotUploadSchema.parse({
        event: JSON.stringify(step.hook),
        manifest: new File([uploadFiles.manifest], "manifest"),
        blob: uploadFiles.blobs,
        boundary: step.boundary,
        prevBoundary: step.prevBoundary ?? SnapshotBoundary.None,
        tree: step.tree,
        prevTree: step.prevTree,
        headMoved: step.headMoved ? "1" : "0",
        filesTruncated: "0",
        worktreeKey,
        worktreeRootName: "assessment-clone",
      });
      const manifest = parseSnapshotManifest(
        step.headMoved ? "" : uploadFiles.manifest,
      );
      const fileVersions = await readSnapshotFileVersions({
        files: manifest.files,
        blobs: upload.blob,
      });
      const input = toSnapshotCaptureEvent({
        upload,
        manifest,
        provider: AgentProviderKind.ClaudeCode,
        receivedAt: atOffset(step.atMs),
      });
      const streamId = await toSnapshotStreamId(worktreeKey);
      const { bodyRefs, bodies } = await toCapturedBodies(input.bodies);
      const snapshot: ProjectedSnapshotEvent = {
        id: await toCaptureEventId({ streamId, seq: input.seq }),
        streamId,
        occurredAt: input.occurredAt,
        payload: snapshotWindowPayloadSchema.parse(
          JSON.parse(JSON.stringify(input.payload)),
        ),
        bodyRefs,
      };
      return {
        event: { ...snapshot, seq: input.seq, kind: input.kind },
        snapshot,
        bodies,
        fileVersions,
      };
    }),
  );
}

// Captured the way the telemetry route writes L0, then round-tripped through
// JSON as jsonb stores the payload.
async function captureExtensionSteps(
  steps: readonly ExtensionStep[],
): Promise<ProjectedCaptureEvent[]> {
  const { id: streamId } = await toExtensionStream();
  return Promise.all(
    steps.map(async ({ event, atMs }) => {
      const input = toExtensionCaptureEvent({
        event: { ...event, occurredAt: atOffset(atMs).toISOString() },
        sentAt: atOffset(atMs),
        receivedAt: atOffset(atMs),
        scopeStartedAt: atOffset(0),
      });
      return {
        id: await toCaptureEventId({ streamId, seq: input.seq }),
        streamId,
        seq: input.seq,
        kind: input.kind,
        payload: extensionCapturePayloadSchema.parse(
          JSON.parse(JSON.stringify(input.payload)),
        ),
        bodyRefs: {},
        occurredAt: input.occurredAt,
      };
    }),
  );
}

/** Turn snapshot steps into the L0 snapshot events and file texts the projector reads. */
export async function toCapturedSnapshots(
  steps: readonly SnapshotStep[],
): Promise<CapturedSnapshots> {
  const captured = await captureSnapshotSteps(steps);
  return {
    snapshots: captured.map(({ snapshot }) => snapshot),
    fileContents: toFileContents(captured),
  };
}

// Built the way the load reads a scope: hook, snapshot and editor events side by
// side on their own streams, with every body they name keyed by sha256.
/** Turn a scenario into the whole input `projectScope` reads. */
export async function toProjectScopeInput({
  hooks,
  snapshots = [],
  extension = [],
  endedAtMs,
  recording = EMPTY_RECORDING,
  commits = [],
}: ScopeScenario): Promise<ProjectScopeInput> {
  const capturedHooks = await toCapturedHooks(hooks);
  const capturedSnapshots = await captureSnapshotSteps(snapshots);
  const extensionEvents = await captureExtensionSteps(extension);
  const extensionStreams =
    extension.length > 0 ? [await toExtensionStream()] : [];
  const hookStreams = await Promise.all(
    [...new Set(hooks.map(({ event }) => event.session_id))].map(toHookStream),
  );
  const snapshotStreams = await Promise.all(
    [
      ...new Set(
        snapshots.map(({ worktreeKey = TEST_WORKTREE_KEY }) => worktreeKey),
      ),
    ].map(
      async (worktreeKey): Promise<ProjectedCaptureStream> => ({
        id: await toSnapshotStreamId(worktreeKey),
        source: CaptureSource.WorkingTreeSnapshot,
        provider: null,
        sourceKey: worktreeKey,
        capabilities: Object.values(CaptureCapability),
      }),
    ),
  );
  const captured = [...capturedHooks, ...capturedSnapshots];
  return {
    scope: {
      id: TEST_SCOPE_ID,
      kind: CaptureScopeKind.Assessment,
      startedAt: atOffset(0),
      endedAt: endedAtMs === undefined ? null : atOffset(endedAtMs),
    },
    streams: [...hookStreams, ...snapshotStreams, ...extensionStreams],
    events: [...captured.map(({ event }) => event), ...extensionEvents],
    bodies: toBodyContents(captured),
    fileContents: toFileContents(capturedSnapshots),
    recording,
    commits,
  };
}
