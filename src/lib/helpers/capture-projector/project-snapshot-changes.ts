import {
  CAPTURE_CODE_CHANGE_NAMESPACE,
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import {
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { buildWriterIntervals } from "@/lib/helpers/capture-projector/build-writer-intervals";
import { isSamePathEitherWay } from "@/lib/helpers/capture-projector/is-same-path-either-way";
import { toContentDiff } from "@/lib/helpers/capture-projector/to-content-diff";
import { toToolCallSpanId } from "@/lib/helpers/capture-projector/to-tool-call-span-id";
import { isIgnoredDiffPath } from "@/lib/helpers/diffs/is-ignored-diff-path";
import { isSameEditPath } from "@/lib/helpers/harness/is-same-edit-path";
import { subtractExplainedHunks } from "@/lib/helpers/harness/subtract-explained-hunks";
import { toStoredCodeEditPatch } from "@/lib/helpers/harness/to-stored-code-edit-patch";
import type { SnapshotManifestFile } from "@/lib/schemas";
import type {
  AgentSpanRow,
  CaptureFileContents,
  HumanActionRow,
  ProjectedAgentSessions,
  ProjectedAgentTurnRow,
  ProjectedAgentTurns,
  ProjectedCodeChangeRow,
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
  fileContents: CaptureFileContents;
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedHookEvent[];
  sessions: ProjectedAgentSessions;
  turns: ProjectedAgentTurns;
  spans: readonly AgentSpanRow[];
  /** The candidate's editor saves, empty without an extension stream. */
  fileSaves: readonly HumanActionRow[];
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

// What every file of one window is replayed against: the checkout's agent edits,
// writers and turns.
type WindowContext = {
  window: SnapshotWindow;
  /** The span of the one shell command the window brackets, if it brackets one. */
  bracketSpanId: string | null;
  agentEdits: readonly ProjectedCodeChangeRow[];
  writers: readonly WriterInterval[];
  turns: readonly ProjectedAgentTurnRow[];
  context: ProjectSnapshotChangesInput;
};

type ProjectFileInput = {
  file: SnapshotManifestFile;
  windowContext: WindowContext;
};

// A stretch of one window between agent edits on a file: what the file held at
// each end, and the edits whose content the stretch can't be checked against.
type ReplayGap = {
  index: number;
  startedAt: Date | null;
  endedAt: Date;
  before: string;
  after: string;
  unsettledEdits: ProjectedCodeChangeRow[];
};

// The walk through a file's landed edits: the gaps so far and the last known text.
type ReplayState = {
  gaps: ReplayGap[];
  content: string;
  startedAt: Date | null;
  unsettledEdits: ProjectedCodeChangeRow[];
};

type ToReplayGapsInput = {
  before: string;
  after: string;
  landed: readonly ProjectedCodeChangeRow[];
  window: SnapshotWindow;
};

type ProjectGapInput = {
  file: SnapshotManifestFile;
  gap: ReplayGap;
  proposals: readonly ProjectedCodeChangeRow[];
  windowContext: WindowContext;
};

type ResidueChange = Pick<
  ProjectedCodeChangeRow,
  | "patch"
  | "patchTruncated"
  | "linesAdded"
  | "linesRemoved"
  | "beforeContent"
  | "afterContent"
>;

type ProjectResidueInput = {
  file: SnapshotManifestFile;
  gapIndex: number;
  startedAt: Date | null;
  endedAt: Date;
  change: ResidueChange;
  /** Agent edits on the file whose content the residue can't be checked against. */
  unsettledEdits: readonly ProjectedCodeChangeRow[];
  windowContext: WindowContext;
};

// The span of anything live for a while: a writer, a turn.
type LiveInterval = Pick<WriterInterval, "startedAt" | "endedAt">;

type ToAttributionInput = {
  path: string;
  writers: readonly WriterInterval[];
  unsettledEdits: readonly ProjectedCodeChangeRow[];
  /** Whether no turn of the checkout's sessions ran at any point in the gap. */
  isIdle: boolean;
  /** Whether the candidate saved the path in their editor during the gap. */
  isSavedInEditor: boolean;
  bracketSpanId: string | null;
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

const NO_CHANGES: ProjectedWindow = {
  snapshotChanges: [],
  landedProposals: [],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Half-open like a window: the start belongs to the stretch before.
function isInInterval(
  startedAt: Date | null,
  endedAt: Date,
  at: Date | null,
): boolean {
  return at !== null && at <= endedAt && (startedAt === null || at > startedAt);
}

// Half-open too: a writer a Stop shows finished is not live after it, and one
// whose Pre closes the window ran none of it.
function overlapsInterval(
  startedAt: Date | null,
  endedAt: Date,
  interval: LiveInterval,
): boolean {
  return (
    interval.startedAt < endedAt &&
    (interval.endedAt === null ||
      startedAt === null ||
      interval.endedAt > startedAt)
  );
}

function isOnFilePath(file: SnapshotManifestFile, path: string): boolean {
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

// A missing sha is a file that did not exist on that side; an unknown one is a
// version the upload skipped, and a binary one has no text to diff.
function readFileContent(
  sha: string | null,
  fileContents: CaptureFileContents,
): string | null {
  return sha === null ? "" : (fileContents.get(sha) ?? null);
}

// Two sessions' writers stay ambiguous unless one ran a command naming the file.
// No writer is the candidate's only when no turn ran or they saved the file: a
// lost hook isn't a human.
function toAttribution({
  path,
  writers,
  unsettledEdits,
  isIdle,
  isSavedInEditor,
  bracketSpanId,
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
      origin:
        isIdle || isSavedInEditor
          ? CodeChangeOrigin.Human
          : CodeChangeOrigin.Untracked,
      attributionBasis: isIdle
        ? CodeChangeAttributionBasis.IdleWindow
        : isSavedInEditor
          ? CodeChangeAttributionBasis.EditorSave
          : CodeChangeAttributionBasis.NoAgentWriter,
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
    // A window from one command's Pre to its Post, with only that command live,
    // pins the change to the command rather than to its turn.
    const isBracketed = isSoleWriter && candidateSpanIds[0] === bracketSpanId;
    return {
      origin: CodeChangeOrigin.AgentShell,
      attributionBasis: isBracketed
        ? CodeChangeAttributionBasis.CommandWindow
        : CodeChangeAttributionBasis.TurnWindow,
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
  file,
  gapIndex,
  startedAt,
  endedAt,
  change,
  unsettledEdits,
  windowContext: { window, bracketSpanId, writers, turns, context },
}: ProjectResidueInput): Promise<ProjectedCodeChangeRow> {
  return {
    ...toAttribution({
      path: file.path,
      writers: writers.filter((writer) =>
        overlapsInterval(startedAt, endedAt, writer),
      ),
      unsettledEdits,
      // A turn whose prompt closes the gap ran none of it.
      isIdle:
        startedAt !== null &&
        !turns.some(
          (turn) =>
            turn.startedAt < endedAt &&
            (turn.endedAt === null || turn.endedAt > startedAt),
        ),
      isSavedInEditor: context.fileSaves.some(
        (save) =>
          save.path !== null &&
          isOnFilePath(file, save.path) &&
          isInInterval(startedAt, endedAt, save.startedAt),
      ),
      bracketSpanId,
    }),
    ...change,
    id: await toCaptureRowId({
      namespace: CAPTURE_CODE_CHANGE_NAMESPACE,
      parts: [window.eventId, file.path, String(gapIndex)],
    }),
    scopeId: context.scopeId,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    status: CodeChangeStatus.Applied,
    path: file.path,
    proposedPatch: null,
    keptLines: null,
    rewrittenLines: null,
    revertedLines: null,
    proposedAt: null,
    resolvedAt: endedAt,
  };
}

// Each landed edit names the file it saw and left, splitting the window between
// them; an edit with unknown text joins, unchecked, the stretch around it.
function toReplayGaps({
  before,
  after,
  landed,
  window,
}: ToReplayGapsInput): ReplayGap[] {
  const walked = landed.reduce<ReplayState>(
    (state, edit) => {
      if (edit.beforeContent === null) {
        return {
          ...state,
          unsettledEdits: [...state.unsettledEdits, edit],
        };
      }
      const gap: ReplayGap = {
        index: state.gaps.length,
        startedAt: state.startedAt,
        endedAt: edit.proposedAt ?? edit.resolvedAt ?? window.at,
        before: state.content,
        after: edit.beforeContent,
        unsettledEdits: state.unsettledEdits,
      };
      return edit.afterContent === null
        ? {
            gaps: [...state.gaps, gap],
            content: edit.beforeContent,
            startedAt: gap.endedAt,
            unsettledEdits: [edit],
          }
        : {
            gaps: [...state.gaps, gap],
            content: edit.afterContent,
            startedAt: edit.resolvedAt,
            unsettledEdits: [],
          };
    },
    {
      gaps: [],
      content: before,
      startedAt: window.startedAt,
      unsettledEdits: [],
    },
  );
  return [
    ...walked.gaps,
    {
      index: walked.gaps.length,
      startedAt: walked.startedAt,
      endedAt: window.at,
      before: walked.content,
      after,
      unsettledEdits: walked.unsettledEdits,
    },
  ];
}

// A proposal whose Post was lost either explains the gap, and so landed, or
// leaves it unattributed.
async function projectGap({
  file,
  gap,
  proposals,
  windowContext,
}: ProjectGapInput): Promise<ProjectedWindow> {
  if (gap.before === gap.after) return NO_CHANGES;
  const residueInput = {
    file,
    gapIndex: gap.index,
    startedAt: gap.startedAt,
    endedAt: gap.endedAt,
    windowContext,
  };
  const diff = toContentDiff({
    oldFileName: file.previousPath ?? file.path,
    newFileName: file.path,
    before: gap.before,
    after: gap.after,
  });
  if (diff === null) {
    return {
      snapshotChanges: [
        await projectResidue({
          ...residueInput,
          change: {
            patch: "",
            patchTruncated: true,
            linesAdded: 0,
            linesRemoved: 0,
            beforeContent: gap.before,
            afterContent: gap.after,
          },
          unsettledEdits: [...gap.unsettledEdits, ...proposals],
        }),
      ],
      landedProposals: [],
    };
  }
  const gapProposals = proposals.filter(({ proposedAt }) =>
    isInInterval(gap.startedAt, gap.endedAt, proposedAt),
  );
  const [residue]: (UnexplainedFileDiff | undefined)[] = subtractExplainedHunks(
    {
      files: [
        { path: file.path, previousPath: file.previousPath, hunks: diff.hunks },
      ],
      explainingEdits: gap.unsettledEdits.filter(
        ({ patchTruncated }) => !patchTruncated,
      ),
    },
  );
  if (!residue) return NO_CHANGES;
  const isExplainedByProposals =
    gapProposals.length > 0 &&
    subtractExplainedHunks({ files: [residue], explainingEdits: gapProposals })
      .length === 0;
  if (isExplainedByProposals) {
    return {
      snapshotChanges: [],
      landedProposals: gapProposals.map(({ id }) => ({
        changeId: id,
        landedAt: gap.endedAt,
      })),
    };
  }
  const stored = toStoredCodeEditPatch({
    oldFileName: file.previousPath ?? file.path,
    newFileName: file.path,
    oldHeader: undefined,
    newHeader: undefined,
    hunks: residue.hunks,
  });
  return {
    snapshotChanges: [
      await projectResidue({
        ...residueInput,
        change: {
          patch: stored.patch,
          patchTruncated: stored.truncated,
          linesAdded: residue.linesAdded,
          linesRemoved: residue.linesRemoved,
          beforeContent: gap.before,
          afterContent: gap.after,
        },
        unsettledEdits: [...gap.unsettledEdits, ...gapProposals],
      }),
    ],
    landedProposals: [],
  };
}

async function projectFile({
  file,
  windowContext,
}: ProjectFileInput): Promise<ProjectedWindow> {
  // Lockfiles and generated output say nothing about how the work was done.
  if (isIgnoredDiffPath(file.path)) return NO_CHANGES;
  const { window, agentEdits, context } = windowContext;
  const onFile = agentEdits.filter(({ path }) => isOnFilePath(file, path));
  const landed = onFile
    .filter(
      (change) =>
        CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(change.status) &&
        isInInterval(window.startedAt, window.at, change.resolvedAt),
    )
    .toSorted(
      (left, right) =>
        (left.resolvedAt?.getTime() ?? 0) -
          (right.resolvedAt?.getTime() ?? 0) || left.id.localeCompare(right.id),
    );
  const proposals = onFile.filter(
    (change) =>
      UNLANDED_STATUSES.has(change.status) &&
      isInInterval(window.startedAt, window.at, change.proposedAt),
  );
  const before = readFileContent(file.beforeSha, context.fileContents);
  const after = readFileContent(file.afterSha, context.fileContents);

  // Without both ends there is nothing to replay: the file changed, by how much
  // and by whom unknown beyond who could have.
  if (before === null || after === null) {
    return {
      snapshotChanges: [
        await projectResidue({
          file,
          gapIndex: 0,
          startedAt: window.startedAt,
          endedAt: window.at,
          change: {
            patch: "",
            patchTruncated: true,
            linesAdded: 0,
            linesRemoved: 0,
            beforeContent: before,
            afterContent: after,
          },
          unsettledEdits: [...landed, ...proposals],
          windowContext,
        }),
      ],
      landedProposals: [],
    };
  }
  const projected = await Promise.all(
    toReplayGaps({ before, after, landed, window }).map((gap) =>
      projectGap({ file, gap, proposals, windowContext }),
    ),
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
  const agentEdits = context.editChanges.filter(
    (change) =>
      change.origin === CodeChangeOrigin.AgentTool &&
      change.sessionId !== null &&
      sessionIds.has(change.sessionId),
  );
  const turns = context.turns.rows.filter(({ sessionId }) =>
    sessionIds.has(sessionId),
  );
  return Promise.all(
    windows.map(async (window): Promise<ProjectedWindow> => {
      if (window.payload.headMoved) return NO_CHANGES;
      const bracketSpanId =
        window.bracketToolUseId === null
          ? null
          : await toToolCallSpanId({
              streamId: window.hookStreamId,
              toolUseId: window.bracketToolUseId,
              eventId: window.eventId,
            });
      const windowContext = {
        window,
        bracketSpanId,
        agentEdits,
        writers,
        turns,
        context,
      };
      const projected = await Promise.all(
        window.payload.files.map((file) =>
          projectFile({ file, windowContext }),
        ),
      );
      return {
        snapshotChanges: projected.flatMap(
          ({ snapshotChanges }) => snapshotChanges,
        ),
        landedProposals: projected.flatMap(
          ({ landedProposals }) => landedProposals,
        ),
      };
    }),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each file is replayed through the agent edits that landed on it, and what the
// edits don't explain is labelled by the agent writers live across that stretch.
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
