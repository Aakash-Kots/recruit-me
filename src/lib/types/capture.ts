import type {
  CaptureCapability,
  CaptureEventKind,
  CaptureEventPageDirection,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import type { CaptureHookPayload, SnapshotWindowPayload } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A body too large or too sensitive to inline, uploaded to Storage beside its event. */
export type CaptureBlobInput = {
  body: string;
  contentType: string;
};

/** What any capture source's payload can be, by its event kind. */
export type CaptureEventPayload = CaptureHookPayload | SnapshotWindowPayload;

/** One raw event ready to append to a capture stream, before its ids are derived. */
export type CaptureEventInput = {
  /** The source's natural key for the event, unique within its stream. */
  seq: string;
  kind: CaptureEventKind;
  payloadVersion: number;
  payload: CaptureEventPayload;
  blob: CaptureBlobInput | null;
  emitterOccurredAt: Date | null;
  sentAt: Date | null;
  receivedAt: Date;
  occurredAt: Date;
};

/** A hook payload trimmed for capture, and the blob its full edit content rides in. */
export type HookCapturePayload = {
  payload: CaptureHookPayload;
  blob: CaptureBlobInput | null;
};

/** A snapshot patch after redaction: null when nothing survived it. */
export type RedactedSnapshotPatch = {
  patch: string | null;
  parseFailed: boolean;
};

/** An assessment attempt as the subject of a capture scope. */
export type AssessmentCaptureSubject = {
  kind: CaptureScopeKind.Assessment;
  assessmentId: string;
};

/** A recorded follow-up as the subject of a capture scope. */
export type FollowUpCaptureSubject = {
  kind: CaptureScopeKind.FollowUp;
  followUpId: string;
};

/** What a capture scope belongs to; each subject has at most one scope. */
export type CaptureScopeSubject =
  | AssessmentCaptureSubject
  | FollowUpCaptureSubject;

/** An event's place in its scope's log, newest first, which a page steps from. */
export type CaptureEventCursor = {
  occurredAt: Date;
  id: string;
};

/** One step of the events page: the events older or newer than a cursor. */
export type CaptureEventPageRequest = {
  direction: CaptureEventPageDirection;
  cursor: CaptureEventCursor;
};

/** Which slice of a scope's capture events the business event log shows. */
export type CaptureEventLogFilter = {
  streamId: string | null;
  kind: CaptureEventKind | null;
};

/** What a capture scope was opened under, as the event log heads it. */
export type CaptureScopeSummary = {
  disclosureVersion: number;
  startedAt: Date;
  endedAt: Date | null;
};

/** One capture stream as the business event log lists it. */
export type CaptureStreamView = {
  id: string;
  source: CaptureSource;
  provider: AgentProviderKind | null;
  sourceKey: string | null;
  capabilities: CaptureCapability[];
  eventCount: number;
  firstEventAt: Date | null;
  lastEventAt: Date | null;
};

/** How many of a scope's capture events one kind accounts for. */
export type CaptureEventKindCount = {
  kind: CaptureEventKind;
  count: number;
};

/** One stored capture event as the business event log renders it. */
export type CaptureEventView = {
  id: string;
  streamId: string;
  source: CaptureSource;
  kind: CaptureEventKind;
  occurredAt: Date;
  /** Whether a body too large or sensitive to inline was stored beside it. */
  hasBlob: boolean;
  payload: CaptureEventPayload;
};

/** One page of an assessment's capture events, beside its streams and how they split. */
export type BusinessCaptureEventLog = {
  /** Null until the attempt is accepted, when its scope opens. */
  scope: CaptureScopeSummary | null;
  streams: CaptureStreamView[];
  /** Over the filtered stream's events, or every stream's, whatever the kind filter. */
  kindCounts: CaptureEventKindCount[];
  totalCount: number;
  matchingCount: number;
  events: CaptureEventView[];
  /** Null at the newest end of the log. */
  newerCursor: CaptureEventCursor | null;
  /** Null at the oldest end of the log. */
  olderCursor: CaptureEventCursor | null;
};

/** One payload field as the business event log prints it. */
export type CaptureEventPayloadEntry = {
  key: string;
  value: string;
};

/** What one orphaned capture blob sweep found and removed. */
export type SweptOrphanedCaptureBlobs = {
  orphanedScopeCount: number;
  removedObjectCount: number;
};
