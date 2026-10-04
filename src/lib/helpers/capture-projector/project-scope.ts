import { applyEditRetention } from "@/lib/helpers/capture-projector/apply-edit-retention";
import { dedupKeylessHooks } from "@/lib/helpers/capture-projector/dedup-keyless-hooks";
import { projectAgentSessions } from "@/lib/helpers/capture-projector/project-agent-sessions";
import { projectCommits } from "@/lib/helpers/capture-projector/project-commits";
import { projectEditChanges } from "@/lib/helpers/capture-projector/project-edit-changes";
import { projectMediaCoverage } from "@/lib/helpers/capture-projector/project-media-coverage";
import { projectSnapshotChanges } from "@/lib/helpers/capture-projector/project-snapshot-changes";
import { projectSpans } from "@/lib/helpers/capture-projector/project-spans";
import { projectTurns } from "@/lib/helpers/capture-projector/project-turns";
import { rebuildSnapshotChain } from "@/lib/helpers/capture-projector/rebuild-snapshot-chain";
import type {
  CaptureRowSet,
  ProjectedCaptureEvent,
  ProjectedHookEvent,
  ProjectedSnapshotEvent,
  ProjectScopeInput,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The scope's events split by source, each in (occurred_at, id) order.
type SplitCaptureEvents = {
  hookEvents: ProjectedHookEvent[];
  snapshots: ProjectedSnapshotEvent[];
};

type CaptureRowIdentity = {
  id: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function splitCaptureEvents(
  events: readonly ProjectedCaptureEvent[],
): SplitCaptureEvents {
  const ordered = events.toSorted(
    (left, right) =>
      left.occurredAt.getTime() - right.occurredAt.getTime() ||
      (left.id < right.id ? -1 : 1),
  );
  return {
    hookEvents: ordered.flatMap(({ payload, ...event }) =>
      "hook_event_name" in payload ? [{ ...event, payload }] : [],
    ),
    snapshots: ordered.flatMap(({ id, streamId, occurredAt, payload }) =>
      "hook_event_name" in payload
        ? []
        : [{ id, streamId, occurredAt, payload }],
    ),
  };
}

function sortById<Row extends CaptureRowIdentity>(rows: readonly Row[]): Row[] {
  return rows.toSorted((left, right) => (left.id < right.id ? -1 : 1));
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Pure and order-free: the same L0 events and inputs give the same rows, in the
// same order, whatever order they were read in.
/** Project one scope's raw capture events and external inputs into its L1 rows. */
export async function projectScope({
  scope,
  streams,
  events,
  blobs,
  recording,
  commits,
}: ProjectScopeInput): Promise<CaptureRowSet> {
  const scopeId = scope.id;
  const split = splitCaptureEvents(events);
  const hookEvents = dedupKeylessHooks(split.hookEvents);
  const sessions = await projectAgentSessions({
    scopeId,
    streams,
    events: hookEvents,
  });
  const turns = await projectTurns({ scopeId, events: hookEvents, sessions });
  const spans = await projectSpans({
    scopeId,
    events: hookEvents,
    sessions,
    turns,
  });
  const snapshotProjection = await projectSnapshotChanges({
    scopeId,
    windows: await rebuildSnapshotChain({
      scopeId,
      snapshots: split.snapshots,
      hookEvents,
    }),
    blobs,
    events: hookEvents,
    sessions,
    turns,
    spans,
    editChanges: await projectEditChanges({
      scopeId,
      streams,
      events: hookEvents,
      blobs,
      sessions,
      turns,
    }),
  });

  return {
    sessions: sortById(sessions.rows),
    turns: sortById(turns.rows),
    spans: sortById(spans),
    // Retention runs over hand and agent changes together, so a later hand edit
    // charges the agent lines it rewrote.
    codeChanges: sortById(
      applyEditRetention([
        ...snapshotProjection.editChanges,
        ...snapshotProjection.snapshotChanges,
      ]),
    ),
    commits: sortById(await projectCommits({ scopeId, commits })),
    mediaCoverage: sortById(await projectMediaCoverage({ scopeId, recording })),
  };
}
