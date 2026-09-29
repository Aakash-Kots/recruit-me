import { and, asc, eq, gte } from "drizzle-orm";
import { parseArgs } from "node:util";
import { RECORDING_OBSERVATION_WINDOW_SEGMENTS } from "@/lib/constants/recording-observations";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { recordingObservationSmokeSchema } from "@/lib/schemas";
import type { ObservableRecordingSegment } from "@/lib/types/recording-observations";
import { gemini } from "@/server/ai/gemini";
import { createVideoCompletion } from "@/server/ai/video-completion";
import { db } from "@/server/db/client";
import { assessmentRecordingSegment } from "@/server/db/schema";
import { withUploadedWindowClips } from "@/server/services/recording-observations/with-uploaded-window-clips";

// Sends one window of a real recording's screen segments to Gemini with a probe
// question, prints the validated answer and its cost, then checks that none of
// the window's uploads are left in the Files API.

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SMOKE_SYSTEM_PROMPT = [
  "You are watching consecutive one-minute clips of a software engineer's screen recording, with their microphone audio.",
  "For each clip, name the application in the foreground, describe what they are doing in one line, and transcribe anything they say aloud.",
  "Describe only what is visible or audible. Never guess at intent.",
].join("\n");

const SMOKE_CONTEXT_TEXT =
  "<context>This is a connectivity probe; no telemetry is attached.</context>";

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    recording: { type: "string" },
    from: { type: "string", default: "0" },
    count: { type: "string", default: String(RECORDING_OBSERVATION_WINDOW_SEGMENTS) },
  },
  strict: true,
});

const fromOrdinal = Number(values.from);
const count = Number(values.count);
if (values.recording === undefined || !Number.isInteger(fromOrdinal) || !Number.isInteger(count) || count < 1) {
  console.error("Usage: bun scripts/dev/smoke-gemini-video.ts --recording <id> [--from <ordinal>] [--count <n>]");
  process.exit(1);
}
if (gemini === null) {
  console.error("GEMINI_API_KEY is not set.");
  process.exit(1);
}

const rows = await db
  .select({
    id: assessmentRecordingSegment.id,
    storageKey: assessmentRecordingSegment.storageKey,
    mimeType: assessmentRecordingSegment.mimeType,
    startedAt: assessmentRecordingSegment.startedAt,
    endedAt: assessmentRecordingSegment.endedAt,
  })
  .from(assessmentRecordingSegment)
  .where(
    and(
      eq(assessmentRecordingSegment.recordingId, values.recording),
      eq(assessmentRecordingSegment.stream, AssessmentRecordingStream.Screen),
      eq(assessmentRecordingSegment.status, AssessmentRecordingSegmentStatus.Uploaded),
      gte(assessmentRecordingSegment.ordinal, fromOrdinal),
    ),
  )
  .orderBy(asc(assessmentRecordingSegment.ordinal))
  .limit(count);
if (rows.length === 0) {
  console.error(`Recording ${values.recording} has no uploaded screen segments from ordinal ${fromOrdinal}.`);
  process.exit(1);
}

// The query filtered on both, so the stored strings are known to be these values.
const segments: ObservableRecordingSegment[] = rows.map((row) => ({
  ...row,
  stream: AssessmentRecordingStream.Screen,
  status: AssessmentRecordingSegmentStatus.Uploaded,
}));
console.log(`window: ${segments.length} clips, ${segments[0]?.startedAt.toISOString()} → ${segments.at(-1)?.endedAt.toISOString()}`);

const startedAt = Date.now();
const result = await withUploadedWindowClips({ segments }, async (clips) => {
  console.log(`uploaded and active after ${Math.round((Date.now() - startedAt) / 1000)}s`);
  return createVideoCompletion({
    stage: LlmCallStage.RecordingObservation,
    systemPrompt: SMOKE_SYSTEM_PROMPT,
    contextText: SMOKE_CONTEXT_TEXT,
    clips,
    schema: recordingObservationSmokeSchema,
  });
});

console.log(`\nanswered after ${Math.round((Date.now() - startedAt) / 1000)}s`);
console.log(JSON.stringify(result.data, null, 2));
console.log(
  `\ntokens: ${result.usage.promptTokens} in (${result.usage.cachedPromptTokens ?? 0} cached) · ${result.usage.completionTokens} out`,
);
console.log(`cost: $${((result.usage.costNanoUsd ?? 0) / 1e9).toFixed(4)}`);

const segmentIds = new Set(segments.map((segment) => segment.id));
const remainingFiles = await Array.fromAsync(await gemini.files.list());
const leftovers = remainingFiles.flatMap((file) =>
  file.displayName !== undefined && segmentIds.has(file.displayName)
    ? [file.name ?? file.displayName]
    : [],
);
if (leftovers.length > 0) {
  console.error(`\nFAIL: ${leftovers.length} uploads were not deleted: ${leftovers.join(", ")}`);
  process.exit(1);
}
console.log("\nall uploads deleted");
process.exit(0);
