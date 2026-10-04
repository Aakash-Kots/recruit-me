import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureBodyField,
  CaptureCapability,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { SnapshotBoundary } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { toCaptureBody } from "@/lib/helpers/capture/to-capture-body";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toHookCaptureEvent } from "@/lib/helpers/capture/to-hook-capture-event";
import { toSnapshotCaptureEvent } from "@/lib/helpers/capture/to-snapshot-capture-event";
import { projectAgentSessions } from "@/lib/helpers/capture-projector/project-agent-sessions";
import { projectSpans } from "@/lib/helpers/capture-projector/project-spans";
import { projectTurns } from "@/lib/helpers/capture-projector/project-turns";
import {
  type CaptureBodyRefs,
  type ClaudeHookEvent,
  captureHookPayloadSchema,
  harnessSnapshotUploadSchema,
  snapshotWindowPayloadSchema,
} from "@/lib/schemas";
import type {
  AgentSpanRow,
  CaptureBody,
  CaptureBodyContents,
  CaptureEventBodies,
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

/** One working-tree snapshot upload in a scenario, fired by `hook` and received at its offset. */
export type SnapshotStep = {
  hook: ClaudeHookEvent;
  boundary: SnapshotBoundary.Prompt | SnapshotBoundary.Stop;
  prevBoundary?: SnapshotBoundary;
  tree: string;
  prevTree?: string;
  patch?: string;
  headMoved?: boolean;
  worktreeKey?: string;
  atMs: number;
};

/** A scenario's snapshot events as L0 stores them, and their patch bodies by sha256. */
export type CapturedSnapshots = {
  snapshots: ProjectedSnapshotEvent[];
  bodies: CaptureBodyContents;
};

/** A whole scope's capture in a scenario: its hooks, snapshots and external inputs. */
export type ScopeScenario = {
  hooks: readonly HookStep[];
  snapshots?: readonly SnapshotStep[];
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

// Parsed through the upload schema as the multipart route does, captured, then
// round-tripped through JSON as jsonb stores the payload.
async function captureSnapshotSteps(
  steps: readonly SnapshotStep[],
): Promise<CapturedSnapshot[]> {
  return Promise.all(
    steps.map(async (step) => {
      const worktreeKey = step.worktreeKey ?? TEST_WORKTREE_KEY;
      const upload = harnessSnapshotUploadSchema.parse({
        event: JSON.stringify(step.hook),
        patch: step.patch ?? "",
        boundary: step.boundary,
        prevBoundary: step.prevBoundary ?? SnapshotBoundary.None,
        tree: step.tree,
        prevTree: step.prevTree,
        headMoved: step.headMoved ? "1" : "0",
        patchTruncated: "0",
        worktreeKey,
        worktreeRootName: "assessment-clone",
      });
      const input = toSnapshotCaptureEvent({
        upload,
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
      };
    }),
  );
}

/** Turn snapshot steps into the L0 snapshot events and bodies the projector reads. */
export async function toCapturedSnapshots(
  steps: readonly SnapshotStep[],
): Promise<CapturedSnapshots> {
  const captured = await captureSnapshotSteps(steps);
  return {
    snapshots: captured.map(({ snapshot }) => snapshot),
    bodies: toBodyContents(captured),
  };
}

// Built the way the load reads a scope: hook and snapshot events side by side
// on their own streams, with every body they name keyed by sha256.
/** Turn a scenario into the whole input `projectScope` reads. */
export async function toProjectScopeInput({
  hooks,
  snapshots = [],
  recording = EMPTY_RECORDING,
  commits = [],
}: ScopeScenario): Promise<ProjectScopeInput> {
  const capturedHooks = await toCapturedHooks(hooks);
  const capturedSnapshots = await captureSnapshotSteps(snapshots);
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
    scope: { id: TEST_SCOPE_ID, kind: CaptureScopeKind.Assessment },
    streams: [...hookStreams, ...snapshotStreams],
    events: captured.map(({ event }) => event),
    bodies: toBodyContents(captured),
    recording,
    commits,
  };
}
