import type { GoogleGenAI } from "@google/genai";
import { FileState } from "@google/genai";
import { setTimeout as sleep } from "node:timers/promises";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import {
  GeminiFileProcessingError,
  GeminiNotConfiguredError,
} from "@/lib/errors/ai";
import {
  RECORDING_OBSERVATION_FILE_POLL_INTERVAL_MS,
  RECORDING_OBSERVATION_FILE_READY_TIMEOUT_MS,
} from "@/lib/constants/recording-observations";
import type {
  ObservableRecordingSegment,
  UploadedWindowClip,
  UploadWindowClipsInput,
} from "@/lib/types/recording-observations";
import { gemini } from "@/server/ai/gemini";
import { toGeminiError } from "@/server/ai/to-gemini-error";
import { downloadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UploadedGeminiFile = {
  /** The Files API resource name, which `files.delete` takes. */
  fileName: string;
  clip: UploadedWindowClip;
};

type UploadClipInput = {
  client: GoogleGenAI;
  segment: ObservableRecordingSegment;
};

type WaitUntilActiveInput = {
  client: GoogleGenAI;
  fileName: string;
};

type DeleteGeminiFilesInput = {
  client: GoogleGenAI;
  fileNames: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Poll one uploaded file until Gemini has processed it, returning its URI. */
async function waitUntilActive({
  client,
  fileName,
}: WaitUntilActiveInput): Promise<string> {
  const deadline = Date.now() + RECORDING_OBSERVATION_FILE_READY_TIMEOUT_MS;
  for (;;) {
    const file = await client.files.get({ name: fileName }).catch((error: unknown) => {
      throw toGeminiError(error);
    });
    if (file.state === FileState.ACTIVE && file.uri !== undefined) {
      return file.uri;
    }
    if (file.state === FileState.FAILED) {
      throw new GeminiFileProcessingError(
        `Gemini failed to process ${fileName}: ${file.error?.message ?? "no reason given"}`,
      );
    }
    if (Date.now() >= deadline) {
      throw new GeminiFileProcessingError(
        `${fileName} was not ready after ${RECORDING_OBSERVATION_FILE_READY_TIMEOUT_MS} ms`,
      );
    }
    await sleep(RECORDING_OBSERVATION_FILE_POLL_INTERVAL_MS);
  }
}

// Never thrown: the answer is already paid for, and Gemini expires files itself.
/** Delete uploaded files, logging any that could not be deleted. */
async function deleteGeminiFiles({
  client,
  fileNames,
}: DeleteGeminiFilesInput): Promise<void> {
  const results = await Promise.allSettled(
    fileNames.map((name) => client.files.delete({ name })),
  );
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error(
        `[recording-observations] failed to delete Gemini file ${fileNames[index]}:`,
        result.reason,
      );
    }
  });
}

// Deletes its own upload when processing fails, since a rejected clip never
// reaches the caller's cleanup.
/** Download one segment from storage, upload it to Gemini, and wait until it is usable. */
async function uploadClip({
  client,
  segment,
}: UploadClipInput): Promise<UploadedGeminiFile> {
  const bytes = await downloadObject(segment.storageKey);
  const uploaded = await client.files
    .upload({
      file: new Blob([bytes], { type: segment.mimeType }),
      // No per-request httpOptions: passing any to files.upload 404s the upload.
      config: { mimeType: segment.mimeType, displayName: segment.id },
    })
    .catch((error: unknown) => {
      throw toGeminiError(error);
    });
  if (uploaded.name === undefined) {
    throw new GeminiFileProcessingError(
      `Gemini returned no file name for segment ${segment.id}`,
    );
  }
  const fileName = uploaded.name;

  try {
    const fileUri = await waitUntilActive({ client, fileName });
    return {
      fileName,
      clip: {
        segmentId: segment.id,
        fileUri,
        mimeType: segment.mimeType,
        startedAt: segment.startedAt,
        endedAt: segment.endedAt,
      },
    };
  } catch (error) {
    await deleteGeminiFiles({ client, fileNames: [fileName] });
    throw error;
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Upload a window's screen segments to Gemini, run `observe` over them, then
 * delete every upload, so no file outlives the step that made it.
 */
export async function withUploadedWindowClips<TResult>(
  input: UploadWindowClipsInput,
  observe: (clips: UploadedWindowClip[]) => Promise<TResult>,
): Promise<TResult> {
  const client = gemini;
  if (client === null) throw new GeminiNotConfiguredError();

  // Camera footage is never sent, and a pending segment has no stored bytes.
  const unobservable = input.segments.find(
    (segment) =>
      segment.stream !== AssessmentRecordingStream.Screen ||
      segment.status !== AssessmentRecordingSegmentStatus.Uploaded,
  );
  if (unobservable !== undefined) {
    throw new GeminiFileProcessingError(
      `Segment ${unobservable.id} is not an uploaded screen segment`,
    );
  }

  const settled = await Promise.allSettled(
    input.segments.map((segment) => uploadClip({ client, segment })),
  );
  const uploaded = settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );

  try {
    const failure = settled.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failure !== undefined) throw failure.reason;
    return await observe(uploaded.map((file) => file.clip));
  } finally {
    await deleteGeminiFiles({
      client,
      fileNames: uploaded.map((file) => file.fileName),
    });
  }
}
