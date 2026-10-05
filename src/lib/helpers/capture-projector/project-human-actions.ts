import {
  CAPTURE_HUMAN_ACTION_NAMESPACE,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { CaptureEventKind, HumanActionKind } from "@/lib/enums/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { toVerificationCategory } from "@/lib/helpers/capture-projector/to-verification-category";
import type {
  HumanActionRow,
  ProjectedExtensionEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectHumanActionsInput = {
  scopeId: string;
  /** Sorted by (occurred_at, id). */
  events: readonly ProjectedExtensionEvent[];
};

// An action before its id is derived, with the event that opened it.
type HumanActionDraft = Omit<
  HumanActionRow,
  "id" | "scopeId" | "projectorVersion"
> & {
  openingEventId: string;
};

// A timed action's fields, before the event that ends it places it in time.
type TimedActionFields = Omit<
  HumanActionDraft,
  "openingEventId" | "startedAt" | "endedAt"
>;

// The walk through the events: the actions so far and an idle spell still open.
type HumanActionWalk = {
  drafts: HumanActionDraft[];
  openIdle: ProjectedExtensionEvent | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_COMMAND = {
  command: null,
  exitCode: null,
  verificationCategory: null,
} as const;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An idle start with no end never closed, so it counts no idle time.
function toOpenIdleDraft(start: ProjectedExtensionEvent): HumanActionDraft {
  return {
    openingEventId: start.id,
    kind: HumanActionKind.Idle,
    path: null,
    ...NO_COMMAND,
    startedAt: start.occurredAt,
    endedAt: null,
    durationMs: null,
  };
}

function toDurationDraft(
  event: ProjectedExtensionEvent,
  draft: TimedActionFields,
): HumanActionDraft {
  return {
    ...draft,
    openingEventId: event.id,
    startedAt: new Date(event.occurredAt.getTime() - (draft.durationMs ?? 0)),
    endedAt: event.occurredAt,
  };
}

// Idle pairs each start with the next end; an end with no start opens where its
// own length says the spell began.
function stepHumanActions(
  walk: HumanActionWalk,
  event: ProjectedExtensionEvent,
): HumanActionWalk {
  const { payload } = event;
  switch (payload.kind) {
    case CaptureEventKind.EditorIdleStarted:
      return {
        drafts: walk.openIdle
          ? [...walk.drafts, toOpenIdleDraft(walk.openIdle)]
          : walk.drafts,
        openIdle: event,
      };
    case CaptureEventKind.EditorIdleEnded: {
      const start = walk.openIdle;
      const idle: HumanActionDraft = start
        ? {
            openingEventId: start.id,
            kind: HumanActionKind.Idle,
            path: null,
            ...NO_COMMAND,
            startedAt: start.occurredAt,
            endedAt: event.occurredAt,
            durationMs:
              event.occurredAt.getTime() - start.occurredAt.getTime(),
          }
        : toDurationDraft(event, {
            kind: HumanActionKind.Idle,
            path: null,
            ...NO_COMMAND,
            durationMs: payload.idleMs,
          });
      return { drafts: [...walk.drafts, idle], openIdle: null };
    }
    case CaptureEventKind.EditorFileSaved:
      return {
        ...walk,
        drafts: [
          ...walk.drafts,
          {
            openingEventId: event.id,
            kind: HumanActionKind.FileSaved,
            path: payload.path,
            ...NO_COMMAND,
            startedAt: event.occurredAt,
            endedAt: event.occurredAt,
            durationMs: 0,
          },
        ],
      };
    case CaptureEventKind.EditorTerminalCommand:
      return {
        ...walk,
        drafts: [
          ...walk.drafts,
          toDurationDraft(event, {
            kind: HumanActionKind.TerminalCommand,
            path: null,
            command: payload.command,
            exitCode: payload.exitCode,
            verificationCategory: toVerificationCategory(payload.command),
            durationMs: payload.durationMs,
          }),
        ],
      };
    case CaptureEventKind.EditorDiffPanelDwell:
      return {
        ...walk,
        drafts: [
          ...walk.drafts,
          toDurationDraft(event, {
            kind: HumanActionKind.DiffViewed,
            path: null,
            ...NO_COMMAND,
            durationMs: payload.ms,
          }),
        ],
      };
    case CaptureEventKind.EditorDiffFileViewed:
      return {
        ...walk,
        drafts: [
          ...walk.drafts,
          toDurationDraft(event, {
            kind: HumanActionKind.DiffViewed,
            path: payload.path,
            ...NO_COMMAND,
            durationMs: payload.ms,
          }),
        ],
      };
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Project a scope's editor extension events into the things the candidate did in their editor. */
export async function projectHumanActions({
  scopeId,
  events,
}: ProjectHumanActionsInput): Promise<HumanActionRow[]> {
  const walk = events.reduce<HumanActionWalk>(stepHumanActions, {
    drafts: [],
    openIdle: null,
  });
  const drafts = walk.openIdle
    ? [...walk.drafts, toOpenIdleDraft(walk.openIdle)]
    : walk.drafts;
  return Promise.all(
    drafts.map(async ({ openingEventId, ...draft }) => ({
      ...draft,
      id: await toCaptureRowId({
        namespace: CAPTURE_HUMAN_ACTION_NAMESPACE,
        parts: [openingEventId],
      }),
      scopeId,
      projectorVersion: CAPTURE_PROJECTOR_VERSION,
    })),
  );
}
