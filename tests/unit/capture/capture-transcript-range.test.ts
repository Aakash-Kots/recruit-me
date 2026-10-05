import { beforeEach, describe, expect, test, vi } from "vitest";
import { HARNESS_TRANSCRIPT_RANGE_MAX_BYTES } from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureEventKind,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { AgentProviderKind } from "@/lib/enums/workbench";
import {
  harnessTranscriptUploadSchema,
  type HarnessTranscriptUpload,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import { captureTranscriptRange } from "@/server/services/capture/capture-transcript-range";
import {
  transcriptPromptLine,
  transcriptSubagentLine,
  transcriptToolUseLine,
} from "./transcript-fixtures";

const { appendCaptureEventsMock } = vi.hoisted(() => ({
  appendCaptureEventsMock: vi.fn(),
}));

vi.mock("@/server/services/capture/append-capture-events", () => ({
  appendCaptureEvents: appendCaptureEventsMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-10-04T10:05:00.000Z");
const SESSION_ID = "6f1e9c74-2a3b-4c8d-9e10-abcdef012345";

const HARNESS = {
  scopeId: "scope_1",
  disclosureVersion: AssessmentDisclosureVersion.V9,
  scopeStartedAt: new Date("2026-10-04T09:00:00.000Z"),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toUpload(range: string): HarnessTranscriptUpload {
  return harnessTranscriptUploadSchema.parse({
    sessionId: SESSION_ID,
    sentAt: "2026-10-04T10:05:00Z",
    range: new File([range], "range"),
  });
}

function appendedEvents(): CaptureEventInput[] {
  return appendCaptureEventsMock.mock.calls.flatMap(
    ([input]) => input.events as CaptureEventInput[],
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("captureTranscriptRange", () => {
  beforeEach(() => {
    appendCaptureEventsMock.mockReset().mockResolvedValue(1);
  });

  test("appends whole lines to the session's transcript stream", async () => {
    const range = `${transcriptPromptLine}\n${transcriptToolUseLine}\n`;
    const consumedBytes = await captureTranscriptRange({
      harness: HARNESS,
      upload: toUpload(range),
      receivedAt: RECEIVED_AT,
    });

    expect(consumedBytes).toBe(new TextEncoder().encode(range).length);
    expect(appendCaptureEventsMock).toHaveBeenCalledWith({
      scopeId: "scope_1",
      scopeKind: CaptureScopeKind.Assessment,
      source: CaptureSource.AgentTranscript,
      provider: AgentProviderKind.ClaudeCode,
      sourceKey: SESSION_ID,
      disclosureVersion: AssessmentDisclosureVersion.V9,
      events: [
        expect.objectContaining({
          kind: CaptureEventKind.TranscriptUserPrompt,
        }),
        expect.objectContaining({ kind: CaptureEventKind.TranscriptAssistant }),
      ],
    });
  });

  test("consumes the whole range and stores nothing before V9", async () => {
    const range = `${transcriptPromptLine}\n`;
    const consumedBytes = await captureTranscriptRange({
      harness: {
        ...HARNESS,
        disclosureVersion: AssessmentDisclosureVersion.V8,
      },
      upload: toUpload(range),
      receivedAt: RECEIVED_AT,
    });

    expect(consumedBytes).toBe(new TextEncoder().encode(range).length);
    expect(appendCaptureEventsMock).not.toHaveBeenCalled();
  });

  test("leaves a torn last line for the next range", async () => {
    const whole = `${transcriptPromptLine}\n`;
    const consumedBytes = await captureTranscriptRange({
      harness: HARNESS,
      upload: toUpload(`${whole}${transcriptToolUseLine.slice(0, 40)}`),
      receivedAt: RECEIVED_AT,
    });

    expect(consumedBytes).toBe(new TextEncoder().encode(whole).length);
    expect(appendedEvents().map(({ kind }) => kind)).toEqual([
      CaptureEventKind.TranscriptUserPrompt,
    ]);
  });

  test("a re-sent range maps to the same seqs, so the append dedupes it", async () => {
    const upload = toUpload(`${transcriptPromptLine}\n`);
    await captureTranscriptRange({
      harness: HARNESS,
      upload,
      receivedAt: RECEIVED_AT,
    });
    await captureTranscriptRange({
      harness: HARNESS,
      upload,
      receivedAt: new Date(RECEIVED_AT.getTime() + 1_000),
    });

    const [first, second] = appendedEvents();
    expect(first?.seq).toBe(second?.seq);
  });

  test("puts a sub-agent's lines on the parent session's stream", async () => {
    await captureTranscriptRange({
      harness: HARNESS,
      upload: toUpload(`${transcriptSubagentLine}\n`),
      receivedAt: RECEIVED_AT,
    });

    expect(appendCaptureEventsMock).toHaveBeenCalledWith(
      expect.objectContaining({ sourceKey: SESSION_ID }),
    );
  });

  test("consumes a full range holding one oversized line, storing none of it", async () => {
    const range = "x".repeat(HARNESS_TRANSCRIPT_RANGE_MAX_BYTES);
    const consumedBytes = await captureTranscriptRange({
      harness: HARNESS,
      upload: toUpload(range),
      receivedAt: RECEIVED_AT,
    });

    expect(consumedBytes).toBe(HARNESS_TRANSCRIPT_RANGE_MAX_BYTES);
    expect(appendedEvents()).toEqual([]);
  });

  test("consumes nothing from a short range with no complete line", async () => {
    const consumedBytes = await captureTranscriptRange({
      harness: HARNESS,
      upload: toUpload(transcriptPromptLine.slice(0, 40)),
      receivedAt: RECEIVED_AT,
    });

    expect(consumedBytes).toBe(0);
    expect(appendedEvents()).toEqual([]);
  });
});
