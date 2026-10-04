import {
  CAPTURE_CODE_CHANGE_NAMESPACE,
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import {
  CaptureBodyField,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { buildWriterIntervals } from "@/lib/helpers/capture-projector/build-writer-intervals";
import { isSamePathEitherWay } from "@/lib/helpers/capture-projector/is-same-path-either-way";
import { readEventBody } from "@/lib/helpers/capture-projector/read-event-body";
import { isIgnoredDiffPath } from "@/lib/helpers/diffs/is-ignored-diff-path";
import { isSameEditPath } from "@/lib/helpers/harness/is-same-edit-path";
import { splitSnapshotPatch } from "@/lib/helpers/harness/split-snapshot-patch";
import { subtractExplainedHunks } from "@/lib/helpers/harness/subtract-explained-hunks";
import { toStoredCodeEditPatch } from "@/lib/helpers/harness/to-stored-code-edit-patch";
import type {
  AgentSpanRow,
  CaptureBodyContents,
  ProjectedCodeChangeRow,
  ProjectedAgentSessions,
  ProjectedAgentTurns,
  ProjectedHookEvent,
  SnapshotWindow,
  WriterInterval,
} from "@/lib/types/capture";
import type { UnexplainedFileDiff } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectSnapshotChangesInput = {
  scopeId: string;
  /** Every checkout's chain, as rebuilt. */
  windows: readonly SnapshotWindow[];
  bodies: CaptureBodyContents;
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  spans: readonly AgentSpanRow[];
  /** The scope's edit-hook changes, before any window has seen them. */
  editChanges: readonly ProjectedCodeChangeRow[];
};

// The edit changes after the windows have been read, and the windows' own changes.
type ProjectedSnapshotChanges = {
  editChanges: ProjectedCodeChangeRow[];
  snapshotChanges: ProjectedCodeChangeRow[];
};

type ProjectChainInput = {
  windows: readonly SnapshotWindow[];
  context: ProjectSnapshotChangesInput;
};

type ProjectWindowInput = {
  window: SnapshotWindow;
  /** The sessions linked to the window's checkout, sub-agents included. */
  sessionIds: ReadonlySet<string>;
  writers: readonly WriterInterval[];
  context: ProjectSnapshotChangesInput;
};

type ProjectResidueInput = {
  window: SnapshotWindow;
  file: UnexplainedFileDiff;
  writers: readonly WriterInterval[];
  /** Agent edits on the window's paths whose content the residue can't be checked against yet. */
  unsettledEdits: readonly ProjectedCodeChangeRow[];
  context: ProjectSnapshotChangesInput;
};

type ToAttributionInput = {
  path: string;
  writers: readonly WriterInterval[];
  unsettledEdits: readonly ProjectedCodeChangeRow[];
};

// Who a residue is credited to, and on what basis.
type SnapshotAttribution = Pick<
  ProjectedCodeChangeRow,
  | "origin"
  | "attributionBasis"
  | "candidateSpanIds"
  | "spanId"
  | "sessionId"
  | "turnId"
>;

// What one window adds: its changes, and the lost-Post proposals it proved landed.
type ProjectedWindow = {
  snapshotChanges: ProjectedCodeChangeRow[];
  landedProposals: LandedProposal[];
};

type LandedProposal = {
  changeId: string;
  landedAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Rejected is inferred at the turn's close, so a lost Post reads as one too.
const UNLANDED_STATUSES: ReadonlySet<CodeChangeStatus> = new Set([
  CodeChangeStatus.Proposed,
  CodeChangeStatus.Rejected,
]);

const COMMAND_TOKEN_SEPARATOR = /[\s;&|<>()]+/;

const COMMAND_TOKEN_DECORATION = /^["'`]+|["'`]+$/g;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isInWindow(window: SnapshotWindow, at: Date | null): boolean {
  return (
    at !== null &&
    at <= window.at &&
    (window.startedAt === null || at > window.startedAt)
  );
}

// Half-open like the window, so a writer a Stop shows finished is not live after it.
function overlapsWindow(
  window: SnapshotWindow,
  writer: WriterInterval,
): boolean {
  return (
    writer.startedAt <= window.at &&
    (writer.endedAt === null ||
      window.startedAt === null ||
      writer.endedAt > window.startedAt)
  );
}

function isOnFilePath(file: UnexplainedFileDiff, path: string): boolean {
  return (
    isSameEditPath(file.path, path) ||
    (file.previousPath !== null && isSameEditPath(file.previousPath, path))
  );
}

function commandNamesPath(command: string, path: string): boolean {
  return command
    .split(COMMAND_TOKEN_SEPARATOR)
    .map((token) =>
      token.replace(COMMAND_TOKEN_DECORATION, "").replace(/^\.\//, ""),
    )
    .some((token) => token !== "" && isSamePathEitherWay(token, path));
}

function toSoleValue(values: readonly (string | null)[]): string | null {
  const distinct = new Set(values);
  return distinct.size === 1 ? ([...distinct][0] ?? null) : null;
}

// One session's writers are the agent's whatever its turn did; two sessions'
// could be either, unless exactly one of them ran a command naming the file.
function toAttribution({
  path,
  writers,
  unsettledEdits,
}: ToAttributionInput): SnapshotAttribution {
  const candidateSpanIds = [
    ...new Set([
      ...unsettledEdits.flatMap(({ spanId }) => (spanId ? [spanId] : [])),
      ...writers.map(({ spanId }) => spanId),
    ]),
  ].toSorted();
  const turnId = toSoleValue([
    ...unsettledEdits.map((edit) => edit.turnId),
    ...writers.map((writer) => writer.turnId),
  ]);
  const sessionId = toSoleValue([
    ...unsettledEdits.map((edit) => edit.sessionId),
    ...writers.map((writer) => writer.sessionId),
  ]);

  if (unsettledEdits.length > 0) {
    return {
      origin: CodeChangeOrigin.Unattributed,
      attributionBasis: CodeChangeAttributionBasis.TurnWindow,
      candidateSpanIds,
      spanId: null,
      sessionId,
      turnId,
    };
  }
  if (writers.length === 0) {
    return {
      origin: CodeChangeOrigin.Human,
      attributionBasis: CodeChangeAttributionBasis.NoAgentWriter,
      candidateSpanIds: null,
      spanId: null,
      sessionId: null,
      turnId: null,
    };
  }
  const naming = [
    ...new Map(
      writers
        .filter(
          ({ command }) => command !== null && commandNamesPath(command, path),
        )
        .map((writer) => [writer.spanId, writer]),
    ).values(),
  ];
  const namingWriter = naming[0];
  if (candidateSpanIds.length > 1 && naming.length === 1 && namingWriter) {
    return {
      origin: CodeChangeOrigin.AgentShell,
      attributionBasis: CodeChangeAttributionBasis.Inferred,
      candidateSpanIds,
      spanId: namingWriter.spanId,
      sessionId: namingWriter.sessionId,
      turnId: namingWriter.turnId,
    };
  }
  if (sessionId !== null) {
    const isSoleWriter = candidateSpanIds.length === 1;
    return {
      origin: CodeChangeOrigin.AgentShell,
      attributionBasis: CodeChangeAttributionBasis.TurnWindow,
      candidateSpanIds: isSoleWriter ? null : candidateSpanIds,
      spanId: isSoleWriter ? (candidateSpanIds[0] ?? null) : null,
      sessionId,
      turnId,
    };
  }
  return {
    origin: CodeChangeOrigin.Unattributed,
    attributionBasis: CodeChangeAttributionBasis.TurnWindow,
    candidateSpanIds,
    spanId: null,
    sessionId: null,
    turnId,
  };
}

async function projectResidue({
  window,
  file,
  writers,
  unsettledEdits,
  context,
}: ProjectResidueInput): Promise<ProjectedCodeChangeRow> {
  const stored = toStoredCodeEditPatch({
    oldFileName: file.previousPath ?? file.path,
    newFileName: file.path,
    oldHeader: undefined,
    newHeader: undefined,
    hunks: file.hunks,
  });
  return {
    ...toAttribution({ path: file.path, writers, unsettledEdits }),
    id: await toCaptureRowId({
      namespace: CAPTURE_CODE_CHANGE_NAMESPACE,
      parts: [window.eventId, file.path],
    }),
    scopeId: context.scopeId,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    status: CodeChangeStatus.Applied,
    path: file.path,
    patch: stored.patch,
    proposedPatch: null,
    patchTruncated: stored.truncated,
    linesAdded: file.linesAdded,
    linesRemoved: file.linesRemoved,
    keptLines: null,
    rewrittenLines: null,
    revertedLines: null,
    proposedAt: null,
    resolvedAt: window.at,
  };
}

// A proposal whose Post was lost either explains the residue, and so landed, or
// leaves it unattributed: a missing hook is never evidence of a human.
async function projectWindow({
  window,
  sessionIds,
  writers,
  context,
}: ProjectWindowInput): Promise<ProjectedWindow> {
  const patch = readEventBody({
    event: window,
    field: CaptureBodyField.SnapshotPatch,
    bodies: context.bodies,
  });
  if (window.payload.headMoved || patch === null) {
    return { snapshotChanges: [], landedProposals: [] };
  }
  const agentEdits = context.editChanges.filter(
    (change) =>
      change.origin === CodeChangeOrigin.AgentTool &&
      change.sessionId !== null &&
      sessionIds.has(change.sessionId),
  );
  const landed = agentEdits.filter(
    (change) =>
      CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(change.status) &&
      isInWindow(window, change.resolvedAt),
  );
  const residue = subtractExplainedHunks({
    files: splitSnapshotPatch({
      patch,
      truncated: window.payload.patchTruncated,
    }),
    explainingEdits: landed,
  });
  const proposals = agentEdits.filter(
    (change) =>
      UNLANDED_STATUSES.has(change.status) &&
      isInWindow(window, change.proposedAt),
  );
  const overlapping = writers.filter((writer) =>
    overlapsWindow(window, writer),
  );

  const projected = await Promise.all(
    residue.map(async (file): Promise<ProjectedWindow> => {
      const fileProposals = proposals.filter(({ path }) =>
        isOnFilePath(file, path),
      );
      const isExplainedByProposals =
        fileProposals.length > 0 &&
        subtractExplainedHunks({
          files: [file],
          explainingEdits: fileProposals,
        }).length === 0;
      if (isExplainedByProposals) {
        return {
          snapshotChanges: [],
          landedProposals: fileProposals.map(({ id }) => ({
            changeId: id,
            landedAt: window.at,
          })),
        };
      }
      // Lockfiles and generated output say nothing about how the work was done,
      // and scripts provisioned before v5 still upload them.
      if (isIgnoredDiffPath(file.path)) {
        return { snapshotChanges: [], landedProposals: [] };
      }
      // A truncated landed edit explains only the lines it kept, so it stays a candidate.
      const unknownLanded = landed.filter(
        (change) => change.patchTruncated && isOnFilePath(file, change.path),
      );
      return {
        snapshotChanges: [
          await projectResidue({
            window,
            file,
            writers: overlapping,
            unsettledEdits: [...fileProposals, ...unknownLanded],
            context,
          }),
        ],
        landedProposals: [],
      };
    }),
  );
  return {
    snapshotChanges: projected.flatMap(
      ({ snapshotChanges }) => snapshotChanges,
    ),
    landedProposals: projected.flatMap(
      ({ landedProposals }) => landedProposals,
    ),
  };
}

// The checkout's sessions are the ones whose hooks fired its snapshots, and
// their sub-agents, which share the parent's working tree.
async function projectChain({
  windows,
  context,
}: ProjectChainInput): Promise<ProjectedWindow[]> {
  const topSessionIds = new Set(
    windows.flatMap(({ hookStreamId }) => {
      const sessionId =
        context.sessions.topSessionIdByStreamId.get(hookStreamId);
      return sessionId === undefined ? [] : [sessionId];
    }),
  );
  const sessionIds = new Set(
    context.sessions.rows
      .filter(
        ({ id, parentSessionId }) =>
          topSessionIds.has(id) ||
          (parentSessionId !== null && topSessionIds.has(parentSessionId)),
      )
      .map(({ id }) => id),
  );
  const writers = buildWriterIntervals({
    sessionIds,
    events: context.events,
    sessions: context.sessions,
    turns: context.turns,
    spans: context.spans,
  });
  return Promise.all(
    windows.map((window) =>
      projectWindow({ window, sessionIds, writers, context }),
    ),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each window's diff, less the agent edits that landed inside it, is labelled by
// the agent writers live across the window: none is the candidate's hand.
/** Attribute every snapshot window's unexplained changes, and land the lost-Post proposals they prove. */
export async function projectSnapshotChanges(
  input: ProjectSnapshotChangesInput,
): Promise<ProjectedSnapshotChanges> {
  const chains = Map.groupBy(input.windows, ({ streamId }) => streamId);
  const projected = (
    await Promise.all(
      [...chains.values()].map((windows) =>
        projectChain({ windows, context: input }),
      ),
    )
  ).flat();
  const landedAtById = new Map<string, Date>();
  for (const { changeId, landedAt } of projected.flatMap(
    ({ landedProposals }) => landedProposals,
  )) {
    const earlier = landedAtById.get(changeId);
    if (!earlier || landedAt < earlier) landedAtById.set(changeId, landedAt);
  }
  return {
    editChanges: input.editChanges.map((change) => {
      const landedAt = landedAtById.get(change.id);
      return landedAt
        ? { ...change, status: CodeChangeStatus.Applied, resolvedAt: landedAt }
        : change;
    }),
    snapshotChanges: projected.flatMap(
      ({ snapshotChanges }) => snapshotChanges,
    ),
  };
}
