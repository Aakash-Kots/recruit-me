import { open, stat, type FileHandle } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import {
  AGENTIC_CONDENSED_FORMAT_VERSION,
  AGENTIC_MAX_LINE_BYTES,
  AGENTIC_RANGE_BODY_LIMIT_BYTES,
  AGENTIC_RANGE_READ_CAP_BYTES,
} from "@/lib/constants/agentic-profile";
import type { AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import { condenseClaudeTranscript } from "@/lib/helpers/agentic-profile/condense-claude-transcript";
import { readFiniteNumber, readRecord } from "@/lib/helpers/common/read-unknown-field";
import type { AgenticRangeUpload, CondensedRecord } from "@/lib/schemas";
import {
  AgenticApiMethod,
  callAgenticApi,
  msUntilDeadline,
  type AgenticApiResponse,
} from "../runtime/agentic-api.ts";
import { FileLockTimeoutError } from "../runtime/file-lock.ts";
import {
  LocalProjectStatus,
  readTranscriptOffsets,
  setLocalProjectStatus,
  updateProfileStatus,
  withProfileLock,
  writeTranscriptOffsets,
  type ProfileConnection,
} from "./profile-state.ts";
import type { RepositoryProject } from "./resolve-project.ts";
import type { ScannedTranscript } from "./scan-transcripts.ts";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Why one transcript's upload stopped. */
export enum TranscriptUploadOutcome {
  CaughtUp = "caught_up",
  ProjectNotIncluded = "project_not_included",
  ProjectExcluded = "project_excluded",
  Revoked = "revoked",
  Failed = "failed",
  /** The caller's deadline passed first; the stored offset resumes it. */
  Deferred = "deferred",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One transcript to bring level with the server, from its acknowledged offset. */
export type UploadTranscriptInput = {
  connection: ProfileConnection;
  project: RepositoryProject;
  transcript: ScannedTranscript;
  source: AgenticCaptureSessionSource;
  homeDir: string;
  /** Epoch ms to stop by; a hook sets it, a connect or sync runs until caught up. */
  deadlineMs?: number;
  /** How long to wait for the profile lock before deferring; absent waits the default. */
  lockWaitMs?: number;
};

type PlannedRange = {
  consumedBytes: number;
  records: CondensedRecord[];
};

type PlanRangeInput = {
  handle: FileHandle;
  fromOffset: number;
  sizeBytes: number;
  projectRoot: string;
  homeDir: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NEWLINE = 0x0a;

// Room for the range's own fields around the records.
const BODY_ENVELOPE_BYTES = 4 * 1024;

const SCAN_CHUNK_BYTES = 1024 * 1024;

const MAX_SEND_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 1_000;

const STATUS_OK = 200;
const STATUS_BAD_REQUEST = 400;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_CONFLICT = 409;
const STATUS_GONE = 410;
const STATUS_TOO_LARGE = 413;
const FIRST_SERVER_ERROR = 500;

const encoder = new TextEncoder();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function readBytes(handle: FileHandle, position: number, length: number): Promise<Uint8Array> {
  const buffer = new Uint8Array(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

// The end of a line too long to condense, so a range can consume it unread.
async function findLineEnd(handle: FileHandle, position: number, sizeBytes: number): Promise<number | null> {
  for (let cursor = position; cursor < sizeBytes; cursor += SCAN_CHUNK_BYTES) {
    const chunk = await readBytes(handle, cursor, Math.min(SCAN_CHUNK_BYTES, sizeBytes - cursor));
    const newline = chunk.indexOf(NEWLINE);
    if (newline !== -1) return cursor + newline;
  }
  return null;
}

// Complete lines only, counted in source bytes so the offset stays exact even
// when a line holds invalid UTF-8. Null means nothing complete to send yet.
async function planRange({
  handle,
  fromOffset,
  sizeBytes,
  projectRoot,
  homeDir,
}: PlanRangeInput): Promise<PlannedRange | null> {
  const available = sizeBytes - fromOffset;
  if (available <= 0) return null;

  let readLength = Math.min(AGENTIC_RANGE_READ_CAP_BYTES, available);
  for (;;) {
    const bytes = await readBytes(handle, fromOffset, readLength);
    const lastNewline = bytes.lastIndexOf(NEWLINE);

    if (lastNewline === -1) {
      if (readLength === available) return null;
      if (readLength < AGENTIC_MAX_LINE_BYTES) {
        readLength = Math.min(AGENTIC_MAX_LINE_BYTES, available);
        continue;
      }
      // A line past the longest the CLI buffers (a huge paste) is skipped: a
      // range with no records consumes it, so the offset can never stick on it.
      const lineEnd = await findLineEnd(handle, fromOffset + readLength, sizeBytes);
      return lineEnd === null ? null : { consumedBytes: lineEnd + 1 - fromOffset, records: [] };
    }

    const complete = bytes.subarray(0, lastNewline + 1);
    const { records } = condenseClaudeTranscript({
      chunk: new TextDecoder().decode(complete),
      projectRoot,
      homeDir,
    });
    const bodyBytes = encoder.encode(JSON.stringify(records)).length + BODY_ENVELOPE_BYTES;
    const firstNewline = complete.indexOf(NEWLINE);
    if (bodyBytes <= AGENTIC_RANGE_BODY_LIMIT_BYTES || firstNewline === lastNewline) {
      return { consumedBytes: complete.length, records };
    }
    // Over the route limit: retry on the lines up to the middle one.
    const middle = complete.lastIndexOf(NEWLINE, Math.floor(lastNewline / 2));
    readLength = (middle === -1 ? firstNewline : middle) + 1;
  }
}

// 5xx and network failures back off and retry, unless the backoff would run
// past the deadline; every other status is final. Null when the server never answered.
async function sendRange(
  connection: ProfileConnection,
  upload: AgenticRangeUpload,
  deadlineMs: number | undefined,
): Promise<AgenticApiResponse | null> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await callAgenticApi({
      apiOrigin: connection.apiOrigin,
      deviceToken: connection.deviceToken,
      method: AgenticApiMethod.Post,
      path: "/sessions/ranges",
      body: upload,
      gzip: true,
      deadlineMs,
    }).catch(() => null);
    const retryable = response === null || response.status >= FIRST_SERVER_ERROR;
    const delayMs = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
    if (!retryable || attempt === MAX_SEND_ATTEMPTS || delayMs >= msUntilDeadline(deadlineMs)) {
      return response;
    }
    await sleep(delayMs);
  }
}

function readAcknowledgedOffset(body: unknown, envelope: string): number | null {
  const offset = readFiniteNumber(readRecord(body, envelope), "acknowledgedOffset");
  return offset !== null && Number.isSafeInteger(offset) && offset >= 0 ? offset : null;
}

async function storeOffset(file: string, offset: number): Promise<void> {
  const offsets = await readTranscriptOffsets();
  await writeTranscriptOffsets({ ...offsets, [file]: offset });
}

// One range under the profile lock: plan it from the stored offset, send it,
// and record the answer. Null means it advanced and there may be more.
async function uploadNextRange({
  connection,
  project,
  transcript,
  source,
  homeDir,
  deadlineMs,
}: UploadTranscriptInput): Promise<TranscriptUploadOutcome | null> {
  const fromOffset = (await readTranscriptOffsets())[transcript.file] ?? 0;
  const { size: sizeBytes } = await stat(transcript.file);
  const handle = await open(transcript.file, "r");
  const range = await planRange({
    handle,
    fromOffset,
    sizeBytes,
    projectRoot: transcript.projectRoot,
    homeDir,
  }).finally(() => handle.close());
  if (range === null) return TranscriptUploadOutcome.CaughtUp;

  const upload: AgenticRangeUpload = {
    projectKey: project.projectKey,
    claudeSessionId: transcript.claudeSessionId,
    agentId: transcript.agentId,
    source,
    fromOffset,
    consumedBytes: range.consumedBytes,
    formatVersion: AGENTIC_CONDENSED_FORMAT_VERSION,
    records: range.records,
  };
  const first = await sendRange(connection, upload, deadlineMs);
  // A range the server refuses would stall the session forever; it is sent
  // again without records, so its bytes are passed over and logged.
  const refused =
    first !== null &&
    (first.status === STATUS_BAD_REQUEST || first.status === STATUS_TOO_LARGE) &&
    range.records.length > 0;
  const response = refused
    ? await sendRange(connection, { ...upload, records: [] }, deadlineMs)
    : first;

  // Cut off by the deadline, not the network: the next hook resumes from the offset.
  if (response === null && msUntilDeadline(deadlineMs) <= 0) {
    return TranscriptUploadOutcome.Deferred;
  }
  if (response === null) {
    await updateProfileStatus({ lastServerStatus: null, lastError: "Could not reach Kismet." });
    return TranscriptUploadOutcome.Failed;
  }
  const refusedError = refused
    ? `Skipped ${range.consumedBytes} bytes of ${transcript.file} the server refused (${first.status}).`
    : null;

  switch (response.status) {
    case STATUS_OK: {
      const acknowledged = readAcknowledgedOffset(response.body, "data");
      if (acknowledged === null || acknowledged <= fromOffset) break;
      await storeOffset(transcript.file, acknowledged);
      await updateProfileStatus({
        lastUploadAt: new Date().toISOString(),
        lastServerStatus: response.status,
        lastError: refusedError,
      });
      return null;
    }
    case STATUS_CONFLICT: {
      const acknowledged = readAcknowledgedOffset(response.body, "error");
      if (acknowledged === null) break;
      await storeOffset(transcript.file, acknowledged);
      return null;
    }
    case STATUS_FORBIDDEN:
      await setLocalProjectStatus(project.projectKey, LocalProjectStatus.Pending);
      return TranscriptUploadOutcome.ProjectNotIncluded;
    case STATUS_GONE:
      await setLocalProjectStatus(project.projectKey, LocalProjectStatus.Excluded);
      return TranscriptUploadOutcome.ProjectExcluded;
    case STATUS_UNAUTHORIZED:
      await updateProfileStatus({ revoked: true, lastServerStatus: response.status });
      return TranscriptUploadOutcome.Revoked;
  }
  await updateProfileStatus({
    lastServerStatus: response.status,
    lastError: refusedError ?? `Kismet answered ${response.status} for ${transcript.file}.`,
  });
  return TranscriptUploadOutcome.Failed;
}

// /////////////////////////////////////////////
/* Upload */
// /////////////////////////////////////////////

// The lock is held per range, not per transcript, so a long backfill never
// outlives the stale-lock threshold and a hook can interleave with a sync. A
// caller with a lock wait defers rather than queue behind another holder.
/** Upload one transcript range by range until it catches up with the file or the server stops it. */
export async function uploadTranscript(
  input: UploadTranscriptInput,
): Promise<TranscriptUploadOutcome> {
  for (;;) {
    const remainingMs = msUntilDeadline(input.deadlineMs);
    if (remainingMs <= 0) return TranscriptUploadOutcome.Deferred;
    const outcome = await withProfileLock(() => uploadNextRange(input), {
      acquireTimeoutMs:
        input.lockWaitMs === undefined ? undefined : Math.min(input.lockWaitMs, remainingMs),
    }).catch((error: unknown) => {
      if (input.lockWaitMs !== undefined && error instanceof FileLockTimeoutError) {
        return TranscriptUploadOutcome.Deferred;
      }
      throw error;
    });
    if (outcome !== null) return outcome;
  }
}
