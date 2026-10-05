import { HumanActionKind } from "@/lib/enums/capture";
import { applyEditRetention } from "@/lib/helpers/capture-projector/apply-edit-retention";
import { dedupKeylessHooks } from "@/lib/helpers/capture-projector/dedup-keyless-hooks";
import { externalizeProjectionBodies } from "@/lib/helpers/capture-projector/externalize-projection-bodies";
import { projectAgentSessions } from "@/lib/helpers/capture-projector/project-agent-sessions";
import { projectCommits } from "@/lib/helpers/capture-projector/project-commits";
import { projectHumanActions } from "@/lib/helpers/capture-projector/project-human-actions";
import { projectEditChanges } from "@/lib/helpers/capture-projector/project-edit-changes";
import { projectMediaCoverage } from "@/lib/helpers/capture-projector/project-media-coverage";
import { projectSnapshotChanges } from "@/lib/helpers/capture-projector/project-snapshot-changes";
import { projectSpans } from "@/lib/helpers/capture-projector/project-spans";
import { projectTranscript } from "@/lib/helpers/capture-projector/project-transcript";
import { projectTurns } from "@/lib/helpers/capture-projector/project-turns";
import { rebuildSnapshotChain } from "@/lib/helpers/capture-projector/rebuild-snapshot-chain";
import type {
  CaptureRowIdentity,
  ProjectedCaptureEvent,
  ProjectedExtensionEvent,
  ProjectedHookEvent,
  ProjectedScope,
  ProjectedSnapshotEvent,
  ProjectedTranscriptEvent,
  ProjectScopeInput,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The scope's events split by source, each in (occurred_at, id) order.
type SplitCaptureEvents = {
  hookEvents: ProjectedHookEvent[];
  snapshots: ProjectedSnapshotEvent[];
  transcriptEvents: ProjectedTranscriptEvent[];
  extensionEvents: ProjectedExtensionEvent[];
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
    snapshots: ordered.flatMap(
      ({ id, streamId, occurredAt, payload, bodyRefs }) =>
        "boundary" in payload
          ? [{ id, streamId, occurredAt, payload, bodyRefs }]
          : [],
    ),
    transcriptEvents: ordered.flatMap(
      ({ id, streamId, seq, occurredAt, payload, bodyRefs }) =>
        "parentUuid" in payload
          ? [{ id, streamId, seq, occurredAt, payload, bodyRefs }]
          : [],
    ),
    extensionEvents: ordered.flatMap(({ id, occurredAt, payload }) =>
      "kind" in payload && !("parentUuid" in payload)
        ? [{ id, occurredAt, payload }]
        : [],
    ),
  };
}

function sortById<Row extends CaptureRowIdentity>(rows: readonly Row[]): Row[] {
  return rows.toSorted((left, right) => (left.id < right.id ? -1 : 1));
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Pure and order-free: the same L0 events and inputs give the same rows and
// bodies, in the same order, whatever order they were read in.
/** Project one scope's raw capture events and external inputs into its L1 rows and their bodies. */
export async function projectScope({
  scope,
  streams,
  events,
  bodies,
  fileContents,
  recording,
  commits,
}: ProjectScopeInput): Promise<ProjectedScope> {
  const scopeId = scope.id;
  const split = splitCaptureEvents(events);
  const humanActions = await projectHumanActions({
    scopeId,
    events: split.extensionEvents,
  });
  const hookEvents = dedupKeylessHooks(split.hookEvents);
  const sessions = await projectAgentSessions({
    scopeId,
    streams,
    events: hookEvents,
  });
  const turns = await projectTurns({
    scopeId,
    events: hookEvents,
    bodies,
    sessions,
  });
  const spans = await projectSpans({
    scopeId,
    events: hookEvents,
    bodies,
    sessions,
    turns,
  });
  const snapshotProjection = await projectSnapshotChanges({
    scopeId,
    windows: await rebuildSnapshotChain({
      scopeId,
      snapshots: split.snapshots,
      hookEvents,
      spans,
    }),
    fileContents,
    events: hookEvents,
    sessions,
    turns,
    spans,
    fileSaves: humanActions.filter(
      ({ kind }) => kind === HumanActionKind.FileSaved,
    ),
    editChanges: await projectEditChanges({
      scopeId,
      streams,
      events: hookEvents,
      bodies,
      sessions,
      turns,
    }),
  });

  // Last, so the transcript's spans and token counts never shift a change's attribution.
  const transcript = await projectTranscript({
    scopeId,
    streams,
    events: split.transcriptEvents,
    bodies,
    sessions,
    turns,
    spans,
  });

  const externalized = await externalizeProjectionBodies({
    turns: sortById(transcript.turns),
    // Retention runs over hand and agent changes together, so a later hand edit
    // charges the agent lines it rewrote.
    codeChanges: sortById(
      applyEditRetention([
        ...snapshotProjection.editChanges,
        ...snapshotProjection.snapshotChanges,
      ]),
    ),
  });

  return {
    rows: {
      sessions: sortById(transcript.sessions),
      turns: externalized.turns,
      spans: sortById(transcript.spans),
      codeChanges: externalized.codeChanges,
      commits: sortById(await projectCommits({ scopeId, commits })),
      mediaCoverage: sortById(
        await projectMediaCoverage({ scopeId, recording }),
      ),
      humanActions: sortById(humanActions),
    },
    bodies: externalized.bodies,
    // Work starts with the clock, not at accept, the same start the coverage
    // stamp measures from. An open scope's work runs as far as its latest event.
    scopeSpan: {
      startedAt: scope.workStartedAt ?? scope.startedAt,
      endedAt:
        scope.endedAt ??
        events.reduce(
          (latest, { occurredAt }) =>
            occurredAt > latest ? occurredAt : latest,
          scope.workStartedAt ?? scope.startedAt,
        ),
    },
    unmatchedCountByStreamId: transcript.unmatchedCountByStreamId,
  };
}
