import { CAPTURE_BLOCKED_SEQ_SUFFIX } from "@/lib/constants/capture";
import { CaptureSource } from "@/lib/enums/capture";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toToolCallSpanId } from "@/lib/helpers/capture-projector/to-tool-call-span-id";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import type { CaptureSnapshotHook, SnapshotOpener } from "@/lib/schemas";
import type {
  AgentSpanRow,
  ProjectedHookEvent,
  ProjectedSnapshotEvent,
  SnapshotWindow,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RebuildSnapshotChainInput = {
  scopeId: string;
  snapshots: readonly ProjectedSnapshotEvent[];
  hookEvents: readonly ProjectedHookEvent[];
  spans: readonly AgentSpanRow[];
};

// The lookups every window's two edges are resolved against.
type ChainLookups = {
  hookTimeById: ReadonlyMap<string, Date>;
  spanById: ReadonlyMap<string, AgentSpanRow>;
};

// One hook edge, as either a window's own hook or the opener's names it.
type HookEdge = {
  boundary: SnapshotBoundary;
  sessionId: string;
  hookStreamId: string;
  /** The firing hook's events, tried in order; the first stored one wins. */
  hookEventNames: readonly ClaudeHookEventName[];
  discriminator: string | null;
};

type ToEdgeTimeInput = {
  edge: HookEdge;
  lookups: ChainLookups;
};

// A window before its place in the chain is known.
type PairedSnapshot = {
  snapshot: ProjectedSnapshotEvent;
  hookStreamId: string;
  at: Date;
  /** The opener's time, or null when the window has no opener or its hook is missing. */
  openedAt: Date | null;
  bracketToolUseId: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A command's close can be either hook, so both are tried for a tool_post edge.
const BOUNDARY_HOOK_EVENT_NAMES: Record<
  SnapshotBoundary,
  readonly ClaudeHookEventName[]
> = {
  [SnapshotBoundary.Prompt]: [ClaudeHookEventName.UserPromptSubmit],
  [SnapshotBoundary.Stop]: [ClaudeHookEventName.Stop],
  [SnapshotBoundary.ToolPre]: [ClaudeHookEventName.PreToolUse],
  [SnapshotBoundary.ToolPost]: [
    ClaudeHookEventName.PostToolUse,
    ClaudeHookEventName.PostToolUseFailure,
  ],
  [SnapshotBoundary.None]: [],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors toClaudeHookDiscriminator over the fields a window keeps of its hook, so
// the hook's seq, and so its event id, can be derived without a lookup.
function toSnapshotHookDiscriminator(hook: CaptureSnapshotHook): string | null {
  switch (hook.hook_event_name) {
    case ClaudeHookEventName.UserPromptSubmit:
    case ClaudeHookEventName.UserPromptExpansion:
    case ClaudeHookEventName.Stop:
    case ClaudeHookEventName.StopFailure:
      return hook.prompt_id ?? null;
    case ClaudeHookEventName.PreToolUse:
    case ClaudeHookEventName.PostToolUse:
    case ClaudeHookEventName.PostToolUseFailure:
      return hook.tool_use_id ?? null;
    case ClaudeHookEventName.SubagentStart:
    case ClaudeHookEventName.SubagentStop:
      return hook.agent_id ?? null;
    default:
      return null;
  }
}

// The allowed delivery is tried before a refused one, which keeps its own seq.
async function toPairedHookTime({
  edge,
  lookups,
}: ToEdgeTimeInput): Promise<Date | null> {
  const { sessionId, hookStreamId, hookEventNames, discriminator } = edge;
  if (discriminator === null) return null;
  const candidateIds = await Promise.all(
    hookEventNames.map(async (hookEventName) => {
      const seq = await toHarnessClientEventId({
        sessionId,
        hookEventName,
        discriminator,
      });
      return Promise.all(
        [seq, `${seq}${CAPTURE_BLOCKED_SEQ_SUFFIX}`].map((candidateSeq) =>
          toCaptureEventId({ streamId: hookStreamId, seq: candidateSeq }),
        ),
      );
    }),
  );
  return (
    candidateIds
      .flat()
      .map((id) => lookups.hookTimeById.get(id))
      .find((time) => time !== undefined) ?? null
  );
}

// A shell edge snaps to its command's span: the async Pre can land late, and the
// span's start already corrects for that.
async function toEdgeTime({
  edge,
  lookups,
}: ToEdgeTimeInput): Promise<Date | null> {
  const { boundary, hookStreamId, discriminator } = edge;
  if (
    discriminator !== null &&
    (boundary === SnapshotBoundary.ToolPre ||
      boundary === SnapshotBoundary.ToolPost)
  ) {
    const span = lookups.spanById.get(
      await toToolCallSpanId({
        streamId: hookStreamId,
        toolUseId: discriminator,
      }),
    );
    const spanTime =
      boundary === SnapshotBoundary.ToolPre ? span?.startedAt : span?.endedAt;
    if (spanTime) return spanTime;
  }
  return toPairedHookTime({ edge, lookups });
}

async function toWindowEdge(
  scopeId: string,
  snapshot: ProjectedSnapshotEvent,
): Promise<HookEdge> {
  const { boundary, hook } = snapshot.payload;
  return {
    boundary,
    sessionId: hook.session_id,
    hookStreamId: await toCaptureStreamId({
      scopeId,
      source: CaptureSource.AgentHooks,
      sourceKey: hook.session_id,
    }),
    hookEventNames: [hook.hook_event_name],
    discriminator: toSnapshotHookDiscriminator(hook),
  };
}

async function toOpenerEdge(
  scopeId: string,
  opener: SnapshotOpener | null,
): Promise<HookEdge | null> {
  if (opener === null || opener.sessionId === null) return null;
  return {
    boundary: opener.boundary,
    sessionId: opener.sessionId,
    hookStreamId: await toCaptureStreamId({
      scopeId,
      source: CaptureSource.AgentHooks,
      sourceKey: opener.sessionId,
    }),
    hookEventNames: BOUNDARY_HOOK_EVENT_NAMES[opener.boundary],
    discriminator: opener.hookKey,
  };
}

// Only a window from one command's Pre to its own Post brackets that command alone.
function toBracketToolUseId(
  window: HookEdge,
  opener: HookEdge | null,
): string | null {
  return opener?.boundary === SnapshotBoundary.ToolPre &&
    window.boundary === SnapshotBoundary.ToolPost &&
    opener.sessionId === window.sessionId &&
    opener.discriminator === window.discriminator
    ? window.discriminator
    : null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The script chains trees per checkout in hook order, and every observation names
// the one before it, so a window spans its two hooks even past skipped commands.
/** Order each checkout's snapshot windows by the hook that fired them, each opening at the hook its opener names. */
export async function rebuildSnapshotChain({
  scopeId,
  snapshots,
  hookEvents,
  spans,
}: RebuildSnapshotChainInput): Promise<SnapshotWindow[]> {
  const lookups: ChainLookups = {
    hookTimeById: new Map(
      hookEvents.map(({ id, occurredAt }) => [id, occurredAt]),
    ),
    spanById: new Map(spans.map((span) => [span.id, span])),
  };
  const paired = await Promise.all(
    snapshots.map(async (snapshot): Promise<PairedSnapshot> => {
      const windowEdge = await toWindowEdge(scopeId, snapshot);
      const openerEdge = await toOpenerEdge(scopeId, snapshot.payload.openedBy);
      return {
        snapshot,
        hookStreamId: windowEdge.hookStreamId,
        at:
          (await toEdgeTime({ edge: windowEdge, lookups })) ??
          snapshot.occurredAt,
        openedAt: openerEdge
          ? await toEdgeTime({ edge: openerEdge, lookups })
          : null,
        bracketToolUseId: toBracketToolUseId(windowEdge, openerEdge),
      };
    }),
  );
  const ordered = paired.toSorted(
    (left, right) =>
      left.at.getTime() - right.at.getTime() ||
      (left.snapshot.id < right.snapshot.id ? -1 : 1),
  );
  const chains = Map.groupBy(ordered, ({ snapshot }) => snapshot.streamId);
  return [...chains.values()]
    .flatMap((chain) =>
      chain.map(
        (
          { snapshot, hookStreamId, at, openedAt, bracketToolUseId },
          index,
        ): SnapshotWindow => ({
          eventId: snapshot.id,
          streamId: snapshot.streamId,
          hookStreamId,
          at,
          startedAt: openedAt ?? chain[index - 1]?.at ?? null,
          bracketToolUseId,
          payload: snapshot.payload,
          bodyRefs: snapshot.bodyRefs,
        }),
      ),
    )
    .toSorted(
      (left, right) =>
        left.at.getTime() - right.at.getTime() ||
        (left.eventId < right.eventId ? -1 : 1),
    );
}
