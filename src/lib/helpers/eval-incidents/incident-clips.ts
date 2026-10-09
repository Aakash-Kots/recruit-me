import {
  EVAL_INCIDENT_CLIP_MAX_SEGMENTS,
  EVAL_INCIDENT_RECORDING_CATCH_TAIL_MS,
  EVAL_INCIDENT_RECORDING_MIN_COVERAGE,
  EVAL_INCIDENT_RECORDING_TAIL_MS,
  EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS,
} from "@/lib/constants/eval-incidents";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import { CaptureMetricName } from "@/lib/enums/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import {
  CaughtMistakeSignal,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { toCoveredMs } from "@/lib/helpers/capture-features/recording-features";
import { parseCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { toCodeChangeTime } from "@/lib/helpers/eval-incidents/incident-context";
import { listCoveredScreenSegments } from "@/lib/helpers/recording-observations/build-observation-windows";
import type { StoredIncidentRecordingWindow } from "@/lib/schemas";
import type { CodeChangeRow } from "@/lib/types/capture";
import type {
  IncidentClip,
  IncidentClips,
  IncidentWindow,
  ToIncidentClipsInput,
  ToIncidentWindowInput,
  ToStoredIncidentWindowInput,
} from "@/lib/types/eval-incidents";
import type { RecordingObservationSegment } from "@/lib/types/recording-observations";
import type { SessionRecord } from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRecordRowInput = {
  record: SessionRecord;
  key: string | null;
};

type UncappedWindow = {
  start: Date;
  end: Date;
  /** Whether the cap keeps the end, where the candidate's reaction is. */
  isEndKept: boolean;
};

type OpenClip = {
  segments: RecordingObservationSegment[];
  incidentKeys: string[];
};

type CoveredWindow = {
  window: IncidentWindow;
  segments: RecordingObservationSegment[];
};

type MsRange = {
  startMs: number;
  endMs: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A zero-length window still names one instant, so it's widened by a
// millisecond rather than overlapping nothing.
/** A window's bounds in milliseconds, at least one wide. */
function toMsRange({ start, end }: Pick<IncidentWindow, "start" | "end">): MsRange {
  const startMs = start.getTime();
  return { startMs, endMs: Math.max(end.getTime(), startMs + 1) };
}

/** Whether a row's stretch overlaps a range. */
function overlapsRange(
  row: Pick<RecordingObservationSegment, "startedAt" | "endedAt">,
  { startMs, endMs }: MsRange,
): boolean {
  return row.startedAt.getTime() < endMs && row.endedAt.getTime() > startMs;
}

/** When the turn a capture key names ended; null for a null or unknown key, or an unfinished turn. */
function findTurnEnd({ record, key }: FindRecordRowInput): Date | null {
  const ref = key === null ? null : parseCaptureKey(key);
  if (ref?.kind !== CaptureEvidenceKeyKind.Event) return null;
  return record.turns.find((turn) => turn.id === ref.id)?.endedAt ?? null;
}

/** The record's code change a capture key names; undefined when the key is null or unknown. */
function findCodeChange({
  record,
  key,
}: FindRecordRowInput): CodeChangeRow | undefined {
  const ref = key === null ? null : parseCaptureKey(key);
  if (ref?.kind !== CaptureEvidenceKeyKind.Change) return undefined;
  return record.codeChanges.find((change) => change.id === ref.id);
}

// The record is frozen, so a turn or change the evidence names but the record
// lacks is a bug; falling back to the row's own times only shortens the window.
/** One incident's window before the cap, per its kind. */
function toUncappedWindow({
  incident,
  record,
}: ToIncidentWindowInput): UncappedWindow {
  const { evidence } = incident;
  const nextPromptAt =
    evidence.nextPromptAt === null ? null : new Date(evidence.nextPromptAt);
  const toTailEnd = (start: Date): Date =>
    nextPromptAt ?? new Date(start.getTime() + EVAL_INCIDENT_RECORDING_TAIL_MS);

  switch (evidence.kind) {
    case EvalIncidentKind.ShippedIssue: {
      const start =
        findTurnEnd({ record, key: evidence.turnKey }) ?? incident.startedAt;
      return { start, end: toTailEnd(start), isEndKept: false };
    }
    case EvalIncidentKind.LargeChange: {
      const start =
        findTurnEnd({ record, key: evidence.turnKey }) ?? incident.startedAt;
      const nextCommitMs = record.commits
        .map((commit) => commit.committedAt.getTime())
        .filter((committedMs) => committedMs > start.getTime())
        .toSorted((left, right) => left - right)[0];
      const tailEnd = toTailEnd(start);
      const end =
        nextCommitMs !== undefined && nextCommitMs < tailEnd.getTime()
          ? new Date(nextCommitMs)
          : tailEnd;
      return { start, end, isEndKept: false };
    }
    case EvalIncidentKind.TestTampering:
      return {
        start: incident.startedAt,
        end: toTailEnd(incident.startedAt),
        isEndKept: false,
      };
    case EvalIncidentKind.AgentFailure:
    case EvalIncidentKind.FalseSuccess:
      return {
        start: incident.startedAt,
        end: toTailEnd(incident.startedAt),
        isEndKept: true,
      };
    case EvalIncidentKind.CaughtMistake: {
      // A rejected or modified change's row starts at the catch itself, so the
      // window reaches back to the proposal to see the noticing.
      const change = findCodeChange({ record, key: evidence.changeKey });
      const isCaughtBeforeLanding =
        evidence.signal === CaughtMistakeSignal.Rejected ||
        evidence.signal === CaughtMistakeSignal.Modified;
      const start =
        (isCaughtBeforeLanding ? change?.proposedAt : null) ??
        incident.startedAt;
      const corrective = findCodeChange({
        record,
        key: evidence.correctiveChangeKey,
      });
      const caughtAt =
        (corrective === undefined ? null : toCodeChangeTime(corrective)) ??
        change?.resolvedAt ??
        incident.startedAt;
      return {
        start,
        end: new Date(caughtAt.getTime() + EVAL_INCIDENT_RECORDING_CATCH_TAIL_MS),
        isEndKept: true,
      };
    }
  }
}

/** One incident's window: when to start and stop watching, capped at five minutes. */
export function toIncidentWindow(input: ToIncidentWindowInput): IncidentWindow {
  const { start, end, isEndKept } = toUncappedWindow(input);
  const startMs = start.getTime();
  const endMs = Math.max(end.getTime(), startMs);
  const isCapped = endMs - startMs > EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS;
  const incidentKey = input.incident.key;
  if (!isCapped) {
    return { incidentKey, start, end: new Date(endMs), isCapped };
  }
  return isEndKept
    ? {
        incidentKey,
        start: new Date(endMs - EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS),
        end: new Date(endMs),
        isCapped,
      }
    : {
        incidentKey,
        start,
        end: new Date(startMs + EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS),
        isCapped,
      };
}

/** An open clip's segments and keys as a keyed clip, its segments renumbered from 1. */
function toIncidentClip(openClip: OpenClip, index: number): IncidentClip[] {
  const segments = openClip.segments.toSorted(
    (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
  );
  const first = segments[0];
  const last = segments.at(-1);
  if (first === undefined || last === undefined) return [];
  return [
    {
      key: `K${index + 1}`,
      ordinal: index + 1,
      startedAt: first.startedAt,
      endedAt: last.endedAt,
      clips: segments.map((segment, clipIndex) => ({
        index: clipIndex + 1,
        segmentId: segment.id,
        storageKey: segment.storageKey,
        mimeType: segment.mimeType,
        startedAt: segment.startedAt,
        endedAt: segment.endedAt,
      })),
      incidentKeys: openClip.incidentKeys,
    },
  ];
}

/** Join a covered window onto the open clip when they share footage and fit, else open a new one. */
function mergeIntoClips(
  openClips: readonly OpenClip[],
  { window, segments }: CoveredWindow,
): OpenClip[] {
  const open = openClips.at(-1);
  const openIds = new Set(open?.segments.map((segment) => segment.id));
  const added = segments.filter((segment) => !openIds.has(segment.id));
  const sharesFootage = added.length < segments.length;
  if (
    open === undefined ||
    !sharesFootage ||
    openIds.size + added.length > EVAL_INCIDENT_CLIP_MAX_SEGMENTS
  ) {
    return [...openClips, { segments, incidentKeys: [window.incidentKey] }];
  }
  return [
    ...openClips.slice(0, -1),
    {
      segments: [...open.segments, ...added],
      incidentKeys: [...open.incidentKeys, window.incidentKey],
    },
  ];
}

// Deterministic from the frozen record, the rows and the segments, so a step
// can recompute its clip from keys alone. Each covered incident is in one clip.
/** Incident windows cut into `K<n>` clips of shared footage, and the incidents too little footage covers. */
export function toIncidentClips({
  windows,
  segments,
  record,
}: ToIncidentClipsInput): IncidentClips {
  const covered = listCoveredScreenSegments({
    mediaCoverage: record.mediaCoverage,
    segments,
  });
  const ordered = windows.toSorted(
    (left, right) =>
      left.start.getTime() - right.start.getTime() ||
      left.incidentKey.localeCompare(right.incidentKey),
  );

  const placed = ordered.map((window) => {
    const range = toMsRange(window);
    const coveredMs = toCoveredMs(record, {
      startedAt: new Date(range.startMs),
      endedAt: new Date(range.endMs),
    });
    const windowSegments = covered.filter((segment) =>
      overlapsRange(segment, range),
    );
    const isCovered =
      windowSegments.length > 0 &&
      coveredMs / (range.endMs - range.startMs) >=
        EVAL_INCIDENT_RECORDING_MIN_COVERAGE;
    return { window, segments: windowSegments, isCovered };
  });

  return {
    clips: placed
      .filter(({ isCovered }) => isCovered)
      .reduce<OpenClip[]>(mergeIntoClips, [])
      .flatMap(toIncidentClip),
    unrecordedKeys: placed
      .filter(({ isCovered }) => !isCovered)
      .map(({ window }) => window.incidentKey),
  };
}

// Same gap test the unrecorded counts use (an explicit uncovered screen row), so
// the flag and the counts it's paired with agree. A take-home has no rows.
/** An incident's window as stored on its recording, with whether it fell in a stretch where work went unrecorded. */
export function toStoredIncidentWindow({
  window,
  mediaCoverage,
  metrics,
}: ToStoredIncidentWindowInput): StoredIncidentRecordingWindow {
  const hasUnrecordedWork =
    (metrics[CaptureMetricName.UnrecordedPromptCount] ?? 0) > 0 ||
    (metrics[CaptureMetricName.UnrecordedEditCount] ?? 0) > 0;
  const range = toMsRange(window);
  const overlapsGap = mediaCoverage.some(
    (row) =>
      row.stream === AssessmentRecordingStream.Screen &&
      !row.covered &&
      overlapsRange(row, range),
  );
  return {
    windowStart: window.start.toISOString(),
    windowEnd: window.end.toISOString(),
    windowCapped: window.isCapped,
    inUnrecordedStretch: hasUnrecordedWork && overlapsGap,
  };
}
