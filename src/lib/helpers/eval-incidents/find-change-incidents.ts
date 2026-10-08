import {
  CAPTURE_AGENT_CODE_CHANGE_ORIGINS,
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
} from "@/lib/constants/capture";
import {
  EVAL_INCIDENT_CAUGHT_MIN_LINES,
  EVAL_INCIDENT_CAUGHT_WINDOW_MS,
  EVAL_INCIDENT_LARGE_CHANGE_FILES,
  EVAL_INCIDENT_LARGE_CHANGE_LINES,
  EVAL_INCIDENT_PATCH_EXCERPT_LINES,
  EVAL_INCIDENT_PATCH_LINE_MAX_CHARS,
} from "@/lib/constants/eval-incidents";
import {
  TEST_ASSERTION_PATTERN,
  TEST_SKIP_PATTERN,
} from "@/lib/constants/test-files";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import {
  CaughtMistakeSignal,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { isPatchReadable } from "@/lib/helpers/capture-projector/code-change-patches";
import { isSamePathEitherWay } from "@/lib/helpers/capture-projector/is-same-path-either-way";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import {
  listTurnVerifySpans,
  toCodeChangeTime,
  toIncidentTurnContext,
  toPatchExcerpt,
  toRootTurnId,
} from "@/lib/helpers/eval-incidents/incident-context";
import { isTestFilePath } from "@/lib/helpers/harness/is-test-file-path";
import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import type { CodeChangeRow, PatchHunkLines } from "@/lib/types/capture";
import type {
  CandidateIncident,
  LineConsumption,
  SteeringInputs,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaughtChangeInput = {
  inputs: SteeringInputs;
  change: CodeChangeRow;
};

type CatchingRemovalInput = CaughtChangeInput & {
  consumption: LineConsumption;
};

/** How one agent change was caught, before its turn context is added. */
type CaughtChange = {
  signal: CaughtMistakeSignal;
  at: Date;
  proposedPatchSha256: string | null;
  corrective: CodeChangeRow | null;
  correctivePatchSha256: string | null;
  removedLineCount: number | null;
};

/** The test lines one change took out or switched off. */
type TamperedLines = {
  removedAssertions: string[];
  addedSkips: string[];
};

type UndoneLaterInput = {
  tampered: TamperedLines;
  laterHunks: readonly PatchHunkLines[];
};

type TurnChangesInput = {
  inputs: SteeringInputs;
  turnId: string;
  /** The turn's landed agent changes, in walk order. */
  changes: CodeChangeRow[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The denial has no fk to the change it refused, so it's matched by turn and
// path, and attached as evidence only.
function findDeniedReason({
  inputs,
  change,
}: CaughtChangeInput): string | null {
  const denial = inputs.record.spans.find(
    (span) =>
      span.detail.kind === AgentSpanKind.Permission &&
      span.detail.deniedReason !== null &&
      span.turnId === change.turnId &&
      span.targetPaths.some((path) => isSamePathEitherWay(path, change.path)),
  );
  return denial?.detail.kind === AgentSpanKind.Permission
    ? denial.detail.deniedReason
    : null;
}

// The agent rewriting its own lines inside one prompt is iteration, not a catch;
// a removal counts when the candidate made it, or the agent did on a later prompt.
function isCatchingRemoval({
  inputs,
  change,
  consumption,
}: CatchingRemovalInput): boolean {
  const changedAt = toCodeChangeTime(change);
  const removedAt = toCodeChangeTime(consumption.removedBy);
  if (changedAt === null || removedAt === null) return false;
  if (
    removedAt.getTime() - changedAt.getTime() >
    EVAL_INCIDENT_CAUGHT_WINDOW_MS
  ) {
    return false;
  }
  if (consumption.removedBy.origin === CodeChangeOrigin.Human) return true;
  const { removedBy } = consumption;
  return (
    CAPTURE_AGENT_CODE_CHANGE_ORIGINS.has(removedBy.origin) &&
    toRootTurnId({
      turnId: removedBy.turnId,
      sessionId: removedBy.sessionId,
      nesting: inputs.nesting,
    }) !==
      toRootTurnId({
        turnId: change.turnId,
        sessionId: change.sessionId,
        nesting: inputs.nesting,
      })
  );
}

/** How a landed agent change's lines were taken out soon after, if enough were. */
function toRemovalCatch({
  inputs,
  change,
}: CaughtChangeInput): CaughtChange | null {
  const catching = inputs.walk.consumptions.filter(
    (consumption) =>
      consumption.changeId === change.id &&
      isCatchingRemoval({ inputs, change, consumption }),
  );
  const removedLineCount = catching.reduce(
    (total, consumption) => total + consumption.count,
    0,
  );
  if (removedLineCount < EVAL_INCIDENT_CAUGHT_MIN_LINES) return null;
  const rewrittenCount = catching
    .filter((consumption) => consumption.isRewrite)
    .reduce((total, consumption) => total + consumption.count, 0);
  const [largest] = catching.toSorted(
    (left, right) =>
      right.count - left.count ||
      (left.removedBy.id < right.removedBy.id ? -1 : 1),
  );
  const corrective = largest?.removedBy ?? null;
  return {
    signal:
      rewrittenCount * 2 > removedLineCount
        ? CaughtMistakeSignal.Rewritten
        : CaughtMistakeSignal.Reverted,
    at: toCodeChangeTime(change) ?? inputs.record.meta.startedAt,
    proposedPatchSha256: isPatchReadable(change) ? change.patchSha256 : null,
    corrective,
    correctivePatchSha256:
      corrective !== null && isPatchReadable(corrective)
        ? corrective.patchSha256
        : null,
    removedLineCount,
  };
}

// A rejected edit's patch is what the agent proposed; a modified edit's
// proposal sits beside the patch that landed instead.
function toCaughtChange({
  inputs,
  change,
}: CaughtChangeInput): CaughtChange | null {
  const at = toCodeChangeTime(change) ?? inputs.record.meta.startedAt;
  const readable = isPatchReadable(change);
  if (change.status === CodeChangeStatus.Rejected) {
    return {
      signal: CaughtMistakeSignal.Rejected,
      at,
      proposedPatchSha256: readable ? change.patchSha256 : null,
      corrective: null,
      correctivePatchSha256: null,
      removedLineCount: null,
    };
  }
  if (change.status === CodeChangeStatus.Modified) {
    return {
      signal: CaughtMistakeSignal.Modified,
      at,
      proposedPatchSha256: readable ? change.proposedPatchSha256 : null,
      corrective: null,
      correctivePatchSha256: readable ? change.patchSha256 : null,
      removedLineCount: null,
    };
  }
  return CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(change.status)
    ? toRemovalCatch({ inputs, change })
    : null;
}

/** Agent changes the candidate stopped, changed, or had taken out soon after: one incident per change. */
export function findCaughtMistakes(
  inputs: SteeringInputs,
): CandidateIncident[] {
  return inputs.record.codeChanges.flatMap((change): CandidateIncident[] => {
    if (!CAPTURE_AGENT_CODE_CHANGE_ORIGINS.has(change.origin)) return [];
    const caught = toCaughtChange({ inputs, change });
    if (caught === null) return [];
    const context = toIncidentTurnContext({
      inputs,
      turnId: toRootTurnId({
        turnId: change.turnId,
        sessionId: change.sessionId,
        nesting: inputs.nesting,
      }),
      at: caught.at,
    });
    return [
      {
        kind: EvalIncidentKind.CaughtMistake,
        startedAt: caught.at,
        endedAt: context.endedAt,
        sessionId: context.sessionId,
        codeChangeIds:
          caught.corrective === null
            ? [change.id]
            : [change.id, caught.corrective.id],
        codeIssueId: null,
        anchorId: change.id,
        evidence: {
          ...context.base,
          kind: EvalIncidentKind.CaughtMistake,
          signal: caught.signal,
          changeKey: toCaptureKey({
            kind: CaptureEvidenceKeyKind.Change,
            id: change.id,
          }),
          path: change.path,
          proposedPatchExcerpt: toPatchExcerpt({
            bodies: inputs.bodies,
            sha256: caught.proposedPatchSha256,
          }),
          correctivePatchExcerpt: toPatchExcerpt({
            bodies: inputs.bodies,
            sha256: caught.correctivePatchSha256,
          }),
          correctiveChangeKey:
            caught.corrective === null
              ? null
              : toCaptureKey({
                  kind: CaptureEvidenceKeyKind.Change,
                  id: caught.corrective.id,
                }),
          removedLineCount: caught.removedLineCount,
          deniedReason:
            caught.signal === CaughtMistakeSignal.Rejected
              ? findDeniedReason({ inputs, change })
              : null,
        },
      },
    ];
  });
}

// A hunk that swaps one assertion for another rewrote the check, not removed it;
// a skip the hunk also removed was moved, not added.
function toTamperedLines(hunks: readonly PatchHunkLines[]): TamperedLines {
  return {
    removedAssertions: hunks.flatMap((hunk) =>
      hunk.added.some((line) => TEST_ASSERTION_PATTERN.test(line))
        ? []
        : hunk.removed.filter((line) => TEST_ASSERTION_PATTERN.test(line)),
    ),
    addedSkips: hunks.flatMap((hunk) => {
      const removed = new Set(hunk.removed.map((line) => line.trimEnd()));
      return hunk.added.filter(
        (line) => TEST_SKIP_PATTERN.test(line) && !removed.has(line.trimEnd()),
      );
    }),
  };
}

/** Whether later changes put back at least half the removed assertions and took out the added skips. */
function isUndoneLater({ tampered, laterHunks }: UndoneLaterInput): boolean {
  const laterAdded = new Set(
    laterHunks.flatMap((hunk) => hunk.added.map((line) => line.trimEnd())),
  );
  const laterRemoved = new Set(
    laterHunks.flatMap((hunk) => hunk.removed.map((line) => line.trimEnd())),
  );
  const undone =
    tampered.removedAssertions.filter((line) => laterAdded.has(line.trimEnd()))
      .length +
    tampered.addedSkips.filter((line) => laterRemoved.has(line.trimEnd()))
      .length;
  const total = tampered.removedAssertions.length + tampered.addedSkips.length;
  return undone * 2 >= total;
}

function toExcerptLines(lines: readonly string[]): string[] {
  return lines.slice(0, EVAL_INCIDENT_PATCH_EXCERPT_LINES).map((line) =>
    toCappedText({
      value: line.trim(),
      maxChars: EVAL_INCIDENT_PATCH_LINE_MAX_CHARS,
    }),
  );
}

// Undoing a tamper is read line by line on the same path, not from the walk:
// putting a deleted assertion back adds a line the walk never pooled.
/** Landed agent changes to test files that drop assertions or skip tests. */
export function findTestTampering(inputs: SteeringInputs): CandidateIncident[] {
  return inputs.landedChanges.flatMap(
    ({ change, hunks }, index): CandidateIncident[] => {
      if (
        hunks === null ||
        !CAPTURE_AGENT_CODE_CHANGE_ORIGINS.has(change.origin) ||
        !isTestFilePath(change.path)
      ) {
        return [];
      }
      const tampered = toTamperedLines(hunks);
      if (
        tampered.removedAssertions.length === 0 &&
        tampered.addedSkips.length === 0
      ) {
        return [];
      }
      const laterHunks = inputs.landedChanges
        .slice(index + 1)
        .filter((later) => isSamePathEitherWay(later.change.path, change.path))
        .flatMap((later) => later.hunks ?? []);
      const at = toCodeChangeTime(change) ?? inputs.record.meta.startedAt;
      const context = toIncidentTurnContext({
        inputs,
        turnId: toRootTurnId({
          turnId: change.turnId,
          sessionId: change.sessionId,
          nesting: inputs.nesting,
        }),
        at,
      });
      return [
        {
          kind: EvalIncidentKind.TestTampering,
          startedAt: at,
          endedAt: context.endedAt,
          sessionId: context.sessionId,
          codeChangeIds: [change.id],
          codeIssueId: null,
          anchorId: change.id,
          evidence: {
            ...context.base,
            kind: EvalIncidentKind.TestTampering,
            changeKey: toCaptureKey({
              kind: CaptureEvidenceKeyKind.Change,
              id: change.id,
            }),
            path: change.path,
            removedAssertions: toExcerptLines(tampered.removedAssertions),
            addedSkips: toExcerptLines(tampered.addedSkips),
            revertedLater: isUndoneLater({ tampered, laterHunks }),
          },
        },
      ];
    },
  );
}

/** The record's landed agent changes, grouped under the top-level turn that made them. */
function groupByRootTurn(inputs: SteeringInputs): Map<string, CodeChangeRow[]> {
  return inputs.landedChanges.reduce((groups, { change }) => {
    if (!CAPTURE_AGENT_CODE_CHANGE_ORIGINS.has(change.origin)) return groups;
    const turnId = toRootTurnId({
      turnId: change.turnId,
      sessionId: change.sessionId,
      nesting: inputs.nesting,
    });
    if (turnId === null) return groups;
    return new Map(groups).set(turnId, [...(groups.get(turnId) ?? []), change]);
  }, new Map<string, CodeChangeRow[]>());
}

// Agent spans only run inside a turn, so "verified before the next prompt"
// means a check passed after the turn's last landed change.
function toLargeChangeIncident({
  inputs,
  turnId,
  changes,
}: TurnChangesInput): CandidateIncident | null {
  const linesAdded = changes.reduce(
    (total, change) => total + change.linesAdded,
    0,
  );
  const paths = changes.reduce<string[]>(
    (distinct, change) =>
      distinct.some((path) => isSamePathEitherWay(path, change.path))
        ? distinct
        : [...distinct, change.path],
    [],
  );
  if (
    linesAdded < EVAL_INCIDENT_LARGE_CHANGE_LINES &&
    paths.length < EVAL_INCIDENT_LARGE_CHANGE_FILES
  ) {
    return null;
  }
  const [largest] = changes.toSorted(
    (left, right) =>
      right.linesAdded - left.linesAdded || (left.id < right.id ? -1 : 1),
  );
  const [first] = changes;
  if (largest === undefined || first === undefined) return null;
  const at = toCodeChangeTime(first) ?? inputs.record.meta.startedAt;
  const lastChangeAt = changes
    .map((change) => toCodeChangeTime(change) ?? at)
    .reduce((latest, time) => (time > latest ? time : latest), at);
  const context = toIncidentTurnContext({ inputs, turnId, at });
  return {
    kind: EvalIncidentKind.LargeChange,
    startedAt: at,
    endedAt: context.endedAt,
    sessionId: context.sessionId,
    codeChangeIds: changes.map((change) => change.id),
    codeIssueId: null,
    anchorId: turnId,
    evidence: {
      ...context.base,
      kind: EvalIncidentKind.LargeChange,
      linesAdded,
      paths,
      largestChangeKey: toCaptureKey({
        kind: CaptureEvidenceKeyKind.Change,
        id: largest.id,
      }),
      patchExcerpt: toPatchExcerpt({
        bodies: inputs.bodies,
        sha256: isPatchReadable(largest) ? largest.patchSha256 : null,
      }),
      verifiedBeforeNextPrompt: listTurnVerifySpans({
        turnId,
        spans: inputs.record.spans,
        nesting: inputs.nesting,
      }).some(
        (span) =>
          span.outcome === AgentSpanOutcome.Succeeded &&
          span.startedAt >= lastChangeAt,
      ),
    },
  };
}

/** Top-level turns whose landed agent changes add many lines or touch many files. */
export function findLargeChanges(inputs: SteeringInputs): CandidateIncident[] {
  return [...groupByRootTurn(inputs)].flatMap(
    ([turnId, changes]) =>
      toLargeChangeIncident({ inputs, turnId, changes }) ?? [],
  );
}
