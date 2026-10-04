import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureCapability, CaptureSource } from "@/lib/enums/capture";
import { AgentProviderKind } from "@/lib/enums/workbench";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toHookCaptureEvent } from "@/lib/helpers/capture/to-hook-capture-event";
import { projectAgentSessions } from "@/lib/helpers/capture-projector/project-agent-sessions";
import { projectSpans } from "@/lib/helpers/capture-projector/project-spans";
import { projectTurns } from "@/lib/helpers/capture-projector/project-turns";
import { type ClaudeHookEvent, captureHookPayloadSchema } from "@/lib/schemas";
import type {
  AgentSpanRow,
  ProjectedAgentSessions,
  ProjectedAgentTurns,
  ProjectedCaptureStream,
  ProjectedHookEvent,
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
  /** Edit blob bodies by event id, as the blob cache returns them. */
  blobs: Record<string, string>;
};

// One captured hook with the blob body the hook route would upload beside it.
type CapturedHook = {
  event: ProjectedHookEvent;
  blobBody: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The scope every scenario projects into. */
export const TEST_SCOPE_ID = "2b0c4f5e-8d7a-4a1b-9c3e-5f6a7b8c9d0e";

const SCENARIO_START_MS = Date.parse("2026-10-04T10:00:00.000Z");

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
      return {
        event: {
          id: await toCaptureEventId({ streamId: stream.id, seq: input.seq }),
          streamId: stream.id,
          seq: input.seq,
          kind: input.kind,
          payload: captureHookPayloadSchema.parse(
            JSON.parse(JSON.stringify(input.payload)),
          ),
          blobKey: null,
          occurredAt: input.occurredAt,
        },
        blobBody: input.blob?.body ?? null,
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

/** Run sessions, turns and spans over a scenario's hooks, keeping their edit blobs. */
export async function projectHooks(
  steps: readonly HookStep[],
): Promise<ProjectedHooks> {
  const captured = await toCapturedHooks(steps);
  const events = captured.map(({ event }) => event);
  const blobs = Object.fromEntries(
    captured.flatMap(({ event, blobBody }) =>
      blobBody === null ? [] : [[event.id, blobBody]],
    ),
  );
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
    sessions,
  });
  const spans = await projectSpans({
    scopeId: TEST_SCOPE_ID,
    events,
    sessions,
    turns,
  });
  return { streams, events, sessions, turns, spans, blobs };
}
