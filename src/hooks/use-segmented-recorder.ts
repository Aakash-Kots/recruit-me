"use client";

import fixWebmDuration from "fix-webm-duration";
import { del, get, keys, set } from "idb-keyval";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  beginAssessmentRecording,
  confirmAssessmentRecordingSegment,
  endAssessmentRecording,
  requestAssessmentRecordingSegmentUpload,
} from "@/app/dashboard/actions";
import {
  ASSESSMENT_RECORDING_AUDIO_BITS_PER_SECOND,
  ASSESSMENT_RECORDING_IDB_KEY_PREFIX,
  ASSESSMENT_RECORDING_MIME_CANDIDATES,
  ASSESSMENT_RECORDING_PERMANENT_UPLOAD_FAILURE_CODES,
  ASSESSMENT_RECORDING_SEGMENT_MS,
  ASSESSMENT_RECORDING_UPLOAD_MAX_ATTEMPTS,
  ASSESSMENT_RECORDING_UPLOAD_RETRY_BASE_MS,
  ASSESSMENT_RECORDING_UPLOAD_RETRY_MAX_MS,
  ASSESSMENT_RECORDING_VIDEO_BITS_PER_SECOND,
} from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingEndReason,
  type AssessmentRecordingKind,
  AssessmentRecordingStream,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import { pickRecordingMimeType } from "@/lib/helpers/assessment-recordings/pick-recording-mime-type";
import { toBaseMimeType } from "@/lib/helpers/common/to-base-mime-type";
import type { EndAssessmentRecordingInput } from "@/lib/schemas";
import type {
  BufferedRecordingSegment,
  SegmentedRecorder,
} from "@/lib/types/assessment-recordings";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseSegmentedRecorderInput = {
  assessmentId: string;
  kind: AssessmentRecordingKind;
  /** Server clock minus local clock, so segment spans land on the server's clock. */
  serverClockOffsetMs: number;
};

/** One stream's recorder for the segment it is capturing now. */
type ActiveSegment = {
  recorder: MediaRecorder;
  /** Settles once the segment has been buffered to IndexedDB. */
  buffered: Promise<void>;
};

/** Everything a stream's rotation loop needs, fixed for the life of a take. */
type StreamRotation = {
  recordingId: string;
  stream: AssessmentRecordingStream;
  mediaStream: MediaStream;
  mimeType: string;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external systems are MediaRecorder, the rotation timers, and IndexedDB.
// Each segment is buffered before it touches the network and deleted only once
// the server has verified it, so a crash or reload loses at most the live minute.
/** Record a take as rotating self-contained segments and upload them in the background. */
export function useSegmentedRecorder({
  assessmentId,
  kind,
  serverClockOffsetMs,
}: UseSegmentedRecorderInput): SegmentedRecorder {
  const [status, setStatus] = useState(RecorderStatus.Idle);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [takeStartedAt, setTakeStartedAt] = useState<Date | null>(null);
  const [lastEndReason, setLastEndReason] =
    useState<AssessmentRecordingEndReason | null>(null);
  const [pendingUploadCount, setPendingUploadCount] = useState(0);

  const activeSegmentsRef = useRef<ReadonlyMap<
    AssessmentRecordingStream,
    ActiveSegment
  >>(new Map());
  const rotationTimerRef = useRef<number | null>(null);
  const uploadQueueRef = useRef<readonly string[]>([]);
  const drainingRef = useRef<Promise<void> | null>(null);
  const stopRef = useRef<SegmentedRecorder["stop"] | null>(null);

  const readServerNow = useCallback(
    () => new Date(Date.now() + serverClockOffsetMs),
    [serverClockOffsetMs],
  );

  // Codes the server will never accept a retry for drop the segment; anything
  // else, including a dropped connection, is worth another attempt.
  const uploadSegment = useCallback(
    async (segment: BufferedRecordingSegment): Promise<boolean> => {
      try {
        const ticket = await requestAssessmentRecordingSegmentUpload({
          assessmentId: segment.assessmentId,
          recordingId: segment.recordingId,
          stream: segment.stream,
          ordinal: segment.ordinal,
          mimeType: segment.mimeType,
          startedAt: segment.startedAt,
          endedAt: segment.endedAt,
          byteSize: segment.blob.size,
        });
        if (!ticket.ok) {
          return ASSESSMENT_RECORDING_PERMANENT_UPLOAD_FAILURE_CODES.has(
            ticket.error.code,
          );
        }

        const response = await fetch(ticket.data.uploadUrl, {
          method: "PUT",
          body: segment.blob,
          headers: { "content-type": toBaseMimeType(segment.mimeType) },
        });
        if (!response.ok) return false;

        const confirmed = await confirmAssessmentRecordingSegment({
          assessmentId: segment.assessmentId,
          segmentId: ticket.data.segmentId,
        });
        return (
          confirmed.ok ||
          ASSESSMENT_RECORDING_PERMANENT_UPLOAD_FAILURE_CODES.has(
            confirmed.error.code,
          )
        );
      } catch {
        return false;
      }
    },
    [],
  );

  // Past the last attempt the segment stays buffered, and the next mount retries it.
  const uploadBufferedSegment = useCallback(
    async (key: string): Promise<void> => {
      for (
        let attempt = 0;
        attempt < ASSESSMENT_RECORDING_UPLOAD_MAX_ATTEMPTS;
        attempt += 1
      ) {
        const segment = await get<BufferedRecordingSegment>(key);
        if (segment === undefined) return;
        if (await uploadSegment(segment)) {
          await del(key);
          return;
        }
        await new Promise((resolve) =>
          window.setTimeout(
            resolve,
            Math.min(
              ASSESSMENT_RECORDING_UPLOAD_RETRY_MAX_MS,
              ASSESSMENT_RECORDING_UPLOAD_RETRY_BASE_MS * 2 ** attempt,
            ),
          ),
        );
      }
    },
    [uploadSegment],
  );

  // One upload at a time, oldest first: segments are small and ordered, and a
  // parallel burst after a reconnect would only compete for the same uplink.
  const enqueueUploads = useCallback(
    (bufferKeys: readonly string[]) => {
      const queued = uploadQueueRef.current;
      uploadQueueRef.current = [
        ...queued,
        ...bufferKeys.filter((key) => !queued.includes(key)),
      ];
      setPendingUploadCount(uploadQueueRef.current.length);
      if (drainingRef.current !== null) return;

      const drain = async () => {
        let key = uploadQueueRef.current[0];
        while (key !== undefined) {
          await uploadBufferedSegment(key);
          const uploadedKey = key;
          uploadQueueRef.current = uploadQueueRef.current.filter(
            (queuedKey) => queuedKey !== uploadedKey,
          );
          setPendingUploadCount(uploadQueueRef.current.length);
          key = uploadQueueRef.current[0];
        }
      };
      drainingRef.current = drain().finally(() => {
        drainingRef.current = null;
      });
    },
    [uploadBufferedSegment],
  );

  const recordSegment = useCallback(
    (rotation: StreamRotation, ordinal: number): ActiveSegment => {
      const recorder = new MediaRecorder(rotation.mediaStream, {
        mimeType: rotation.mimeType,
        videoBitsPerSecond: ASSESSMENT_RECORDING_VIDEO_BITS_PER_SECOND,
        audioBitsPerSecond: ASSESSMENT_RECORDING_AUDIO_BITS_PER_SECOND,
      });
      const startedAt = readServerNow();
      const buffered = new Promise<void>((resolve) => {
        recorder.addEventListener(
          "dataavailable",
          (event) => {
            const endedAt = readServerNow();
            const durationMs = endedAt.getTime() - startedAt.getTime();
            // Chromium writes WebM without a duration, which leaves it unseekable.
            const fixedBlob =
              toBaseMimeType(rotation.mimeType) === "video/webm"
                ? fixWebmDuration(event.data, durationMs, { logger: false })
                : Promise.resolve(event.data);
            const key = [
              ASSESSMENT_RECORDING_IDB_KEY_PREFIX,
              assessmentId,
              rotation.recordingId,
              rotation.stream,
              ordinal,
            ].join(":");

            void fixedBlob
              .then((blob) =>
                set(key, {
                  assessmentId,
                  recordingId: rotation.recordingId,
                  stream: rotation.stream,
                  ordinal,
                  mimeType: rotation.mimeType,
                  startedAt,
                  endedAt,
                  blob,
                } satisfies BufferedRecordingSegment),
              )
              .then(() => enqueueUploads([key]))
              // A segment IndexedDB refuses, over quota, is lost and shows as a gap.
              .catch(() => undefined)
              .finally(resolve);
          },
          { once: true },
        );
      });
      recorder.start();
      return { recorder, buffered };
    },
    [assessmentId, enqueueUploads, readServerNow],
  );

  const stopRecorders = useCallback(async () => {
    if (rotationTimerRef.current !== null) {
      window.clearInterval(rotationTimerRef.current);
      rotationTimerRef.current = null;
    }
    const active = [...activeSegmentsRef.current.values()];
    activeSegmentsRef.current = new Map();
    active.forEach(({ recorder }) => {
      if (recorder.state !== "inactive") recorder.stop();
    });
    await Promise.all(active.map(({ buffered }) => buffered));
  }, []);

  const flush = useCallback(async () => {
    while (drainingRef.current !== null) await drainingRef.current;
  }, []);

  // Uploads keep draining after the stop; a caller that needs them landed awaits
  // `flush` itself.
  const stop = useCallback<SegmentedRecorder["stop"]>(
    async (endReason: EndAssessmentRecordingInput["endReason"]) => {
      if (recordingId === null) return;
      setStatus(RecorderStatus.Stopping);
      await stopRecorders();
      // A take whose end never lands is ended by the next begin instead.
      await endAssessmentRecording({
        assessmentId,
        recordingId,
        endReason,
      }).catch(() => null);
      setRecordingId(null);
      setTakeStartedAt(null);
      setLastEndReason(endReason);
      setStatus(
        endReason === AssessmentRecordingEndReason.Completed
          ? RecorderStatus.Finished
          : RecorderStatus.Interrupted,
      );
    },
    [assessmentId, recordingId, stopRecorders],
  );

  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  // The new recorder starts before the old one stops, so the seam between two
  // segments is as short as the browser can make it.
  const start = useCallback<SegmentedRecorder["start"]>(async () => {
    const { screenStream, cameraStream } =
      useAssessmentRecordingStore.getState();
    if (screenStream === null) {
      setStatus(RecorderStatus.Failed);
      return { ok: false, message: "Share your screen and microphone first" };
    }
    const mimeType = pickRecordingMimeType({
      candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
      isTypeSupported: (candidate) => MediaRecorder.isTypeSupported(candidate),
    });
    if (mimeType === null) {
      setStatus(RecorderStatus.Failed);
      return { ok: false, message: "This browser can't record your screen" };
    }

    const begun = await beginAssessmentRecording({ assessmentId, kind }).catch(
      () => null,
    );
    if (!begun?.ok) {
      setStatus(RecorderStatus.Failed);
      return {
        ok: false,
        message:
          begun?.error.message ?? "The recording couldn't start. Try again.",
      };
    }

    const rotations: readonly StreamRotation[] = [
      {
        recordingId: begun.data.recordingId,
        stream: AssessmentRecordingStream.Screen,
        mediaStream: screenStream,
        mimeType,
      },
      ...(cameraStream === null
        ? []
        : [
            {
              recordingId: begun.data.recordingId,
              stream: AssessmentRecordingStream.Camera,
              mediaStream: cameraStream,
              mimeType,
            },
          ]),
    ];

    let ordinal = 0;
    activeSegmentsRef.current = new Map(
      rotations.map((rotation) => [
        rotation.stream,
        recordSegment(rotation, ordinal),
      ]),
    );
    rotationTimerRef.current = window.setInterval(() => {
      ordinal += 1;
      const previous = [...activeSegmentsRef.current.values()];
      activeSegmentsRef.current = new Map(
        rotations.map((rotation) => [
          rotation.stream,
          recordSegment(rotation, ordinal),
        ]),
      );
      previous.forEach(({ recorder }) => recorder.stop());
    }, ASSESSMENT_RECORDING_SEGMENT_MS);

    setRecordingId(begun.data.recordingId);
    setTakeStartedAt(begun.data.startedAt);
    setLastEndReason(null);
    setStatus(RecorderStatus.Recording);
    return { ok: true };
  }, [assessmentId, kind, recordSegment]);

  // The external system is the capture itself: the browser's own "Stop sharing"
  // ends the screen track, and an unplugged device ends a camera or mic track.
  useEffect(() => {
    if (status !== RecorderStatus.Recording) return;
    const { screenStream, cameraStream } =
      useAssessmentRecordingStore.getState();
    const [screenTrack, ...otherScreenTracks] =
      screenStream?.getVideoTracks() ?? [];
    const deviceTracks = [
      ...otherScreenTracks,
      ...(screenStream?.getAudioTracks() ?? []),
      ...(cameraStream?.getTracks() ?? []),
    ];
    const handleShareStopped = () =>
      void stopRef.current?.(AssessmentRecordingEndReason.ShareStopped);
    const handleDeviceLost = () =>
      void stopRef.current?.(AssessmentRecordingEndReason.DeviceLost);

    screenTrack?.addEventListener("ended", handleShareStopped);
    deviceTracks.forEach((track) =>
      track.addEventListener("ended", handleDeviceLost),
    );
    return () => {
      screenTrack?.removeEventListener("ended", handleShareStopped);
      deviceTracks.forEach((track) =>
        track.removeEventListener("ended", handleDeviceLost),
      );
    };
  }, [status]);

  // The external system is IndexedDB: segments a closed tab or a crash left
  // behind are uploaded on the next mount, while the window is still open.
  useEffect(() => {
    const prefix = `${ASSESSMENT_RECORDING_IDB_KEY_PREFIX}:${assessmentId}:`;
    void keys().then((bufferKeys) =>
      enqueueUploads(
        bufferKeys
          .filter((key): key is string => typeof key === "string")
          .filter((key) => key.startsWith(prefix)),
      ),
    );
  }, [assessmentId, enqueueUploads]);

  // The external system is MediaRecorder: leaving the page stops the live
  // segments, which still buffer, and the take is ended by the next begin.
  useEffect(() => () => void stopRecorders(), [stopRecorders]);

  return {
    status,
    recordingId,
    takeStartedAt,
    lastEndReason,
    pendingUploadCount,
    start,
    stop,
    flush,
  };
}
