import { CAPTURE_LANDED_CODE_CHANGE_STATUSES } from "@/lib/constants/capture";
import { CodeEvalIssuesInputStatus } from "@/lib/enums/eval-incidents";
import {
  compareCodeChangeOrder,
  isPatchReadable,
} from "@/lib/helpers/capture-projector/code-change-patches";
import { isSamePathEitherWay } from "@/lib/helpers/capture-projector/is-same-path-either-way";
import {
  attributeHeadLines,
  toLandedCodeChanges,
  walkHeadLines,
} from "@/lib/helpers/eval-incidents/head-line-walk";
import type { CodeChangeRow } from "@/lib/types/capture";
import type {
  SteeringInputs,
  ToSteeringInputsInput,
} from "@/lib/types/eval-incidents";
import type { SessionRecord } from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Unreadable patches are never named: their stored body is the empty patch, and
// the walk skips them anyway. Only each path's first landed change holds starter text.
/** The bodies Steering's walk and evidence read: readable patches, starter files, and top-level prompts and replies. */
export function listIncidentBodySha256s(record: SessionRecord): string[] {
  const readableChanges = record.codeChanges.filter(isPatchReadable);
  const firstLandedByPath = record.codeChanges
    .filter((change) => CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(change.status))
    .toSorted(compareCodeChangeOrder)
    .reduce<CodeChangeRow[]>(
      (firsts, change) =>
        firsts.some((first) => isSamePathEitherWay(first.path, change.path))
          ? firsts
          : [...firsts, change],
      [],
    );
  const topLevelSessionIds = new Set(
    record.sessions
      .filter((session) => session.parentSpanId === null)
      .map((session) => session.id),
  );
  const topLevelTurns = record.turns.filter((turn) =>
    topLevelSessionIds.has(turn.sessionId),
  );
  return [
    ...readableChanges.flatMap((change) => [
      change.patchSha256,
      ...(change.proposedPatchSha256 === null
        ? []
        : [change.proposedPatchSha256]),
    ]),
    ...firstLandedByPath.flatMap((change) =>
      change.beforeSha256 === null ? [] : [change.beforeSha256],
    ),
    ...topLevelTurns.flatMap((turn) => [
      turn.promptSha256,
      ...(turn.finalReplySha256 === null ? [] : [turn.finalReplySha256]),
    ]),
  ];
}

// The walk runs once here; every finder and every issue's attribution reads it.
/** What the finders read: the record's landed changes walked to the head, and Code's issues attributed. */
export function toSteeringInputs({
  record,
  bodies,
  codeIssues,
}: ToSteeringInputsInput): SteeringInputs {
  const landedChanges = toLandedCodeChanges({
    codeChanges: record.codeChanges,
    bodies,
  });
  const walk = walkHeadLines({ landedChanges, bodies });
  return {
    record,
    bodies,
    codeIssues,
    landedChanges,
    walk,
    nesting: {
      turnById: new Map(record.turns.map((turn) => [turn.id, turn])),
      spanById: new Map(record.spans.map((span) => [span.id, span])),
      sessionById: new Map(
        record.sessions.map((session) => [session.id, session]),
      ),
    },
    attributedIssues:
      codeIssues.status === CodeEvalIssuesInputStatus.Read
        ? codeIssues.issues.map((issue) => ({
            issue,
            ...attributeHeadLines({ walk, citations: issue.citations }),
          }))
        : [],
  };
}
