import { CAPTURE_BLOCKED_SEQ_SUFFIX } from "@/lib/constants/capture";
import { CaptureSource } from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import type { CaptureSnapshotHook } from "@/lib/schemas";
import type {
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
};

type ToPairedTimeInput = {
  snapshot: ProjectedSnapshotEvent;
  hookStreamId: string;
  hookTimeById: ReadonlyMap<string, Date>;
};

// A window before its place in the chain is known.
type PairedSnapshot = {
  snapshot: ProjectedSnapshotEvent;
  hookStreamId: string;
  at: Date;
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
async function toPairedTime({
  snapshot,
  hookStreamId,
  hookTimeById,
}: ToPairedTimeInput): Promise<Date> {
  const { hook } = snapshot.payload;
  const discriminator = toSnapshotHookDiscriminator(hook);
  if (discriminator === null) return snapshot.occurredAt;
  const seq = await toHarnessClientEventId({
    sessionId: hook.session_id,
    hookEventName: hook.hook_event_name,
    discriminator,
  });
  const candidateIds = await Promise.all(
    [seq, `${seq}${CAPTURE_BLOCKED_SEQ_SUFFIX}`].map((candidateSeq) =>
      toCaptureEventId({ streamId: hookStreamId, seq: candidateSeq }),
    ),
  );
  const pairedTime = candidateIds
    .map((id) => hookTimeById.get(id))
    .find((time) => time !== undefined);
  return pairedTime ?? snapshot.occurredAt;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The script chains trees per checkout in hook order, so a missing window only
// widens the next one back to the last known time: its changes are never seen.
/** Order each checkout's snapshot windows by the hook that fired them, each opening where the last closed. */
export async function rebuildSnapshotChain({
  scopeId,
  snapshots,
  hookEvents,
}: RebuildSnapshotChainInput): Promise<SnapshotWindow[]> {
  const hookTimeById = new Map(
    hookEvents.map(({ id, occurredAt }) => [id, occurredAt]),
  );
  const paired = await Promise.all(
    snapshots.map(async (snapshot): Promise<PairedSnapshot> => {
      const hookStreamId = await toCaptureStreamId({
        scopeId,
        source: CaptureSource.AgentHooks,
        sourceKey: snapshot.payload.hook.session_id,
      });
      return {
        snapshot,
        hookStreamId,
        at: await toPairedTime({ snapshot, hookStreamId, hookTimeById }),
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
        ({ snapshot, hookStreamId, at }, index): SnapshotWindow => ({
          eventId: snapshot.id,
          streamId: snapshot.streamId,
          hookStreamId,
          at,
          startedAt: chain[index - 1]?.at ?? null,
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
