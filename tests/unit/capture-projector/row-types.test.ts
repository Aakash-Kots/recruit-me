import { describe, expect, expectTypeOf, test } from "vitest";
import { CAPTURE_AGENT_TURN_NAMESPACE } from "@/lib/constants/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import type {
  AgentSessionRow,
  AgentSpanRow,
  AgentTurnRow,
  CaptureAnnotationRow,
  CaptureCommitRow,
  CodeChangeRow,
  HumanActionRow,
  MediaCoverageRow,
  StoredCaptureRow,
} from "@/lib/types/capture";
import type {
  AgentSession,
  AgentSpan,
  AgentTurn,
  CaptureAnnotation,
  CaptureCommit,
  CodeChange,
  HumanAction,
  MediaCoverage,
} from "@/server/db/types";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("L1 row types", () => {
  test("each pure row, with its enums read back as literals, is exactly its table's select", () => {
    expectTypeOf<
      StoredCaptureRow<AgentSessionRow>
    >().toEqualTypeOf<AgentSession>();
    expectTypeOf<StoredCaptureRow<AgentTurnRow>>().toEqualTypeOf<AgentTurn>();
    expectTypeOf<StoredCaptureRow<AgentSpanRow>>().toEqualTypeOf<AgentSpan>();
    expectTypeOf<StoredCaptureRow<CodeChangeRow>>().toEqualTypeOf<CodeChange>();
    expectTypeOf<
      StoredCaptureRow<CaptureCommitRow>
    >().toEqualTypeOf<CaptureCommit>();
    expectTypeOf<
      StoredCaptureRow<MediaCoverageRow>
    >().toEqualTypeOf<MediaCoverage>();
    expectTypeOf<
      StoredCaptureRow<HumanActionRow>
    >().toEqualTypeOf<HumanAction>();
  });

  test("an annotation row is its table's select without the database's created_at", () => {
    expectTypeOf<StoredCaptureRow<CaptureAnnotationRow>>().toEqualTypeOf<
      Omit<CaptureAnnotation, "createdAt">
    >();
  });

  test("a pure row is assignable to its table's select, so the projector writes it as is", () => {
    expectTypeOf<AgentSessionRow>().toExtend<AgentSession>();
    expectTypeOf<AgentSpanRow>().toExtend<AgentSpan>();
    expectTypeOf<CodeChangeRow>().toExtend<CodeChange>();
  });
});

describe("toCaptureRowId", () => {
  test("derives the same id from the same parts, and joins a null part as empty", async () => {
    const id = await toCaptureRowId({
      namespace: CAPTURE_AGENT_TURN_NAMESPACE,
      parts: ["stream-1", null, "prompt-1"],
    });

    expect(id).toBe(
      await toCaptureRowId({
        namespace: CAPTURE_AGENT_TURN_NAMESPACE,
        parts: ["stream-1", "", "prompt-1"],
      }),
    );
    expect(id).not.toBe(
      await toCaptureRowId({
        namespace: CAPTURE_AGENT_TURN_NAMESPACE,
        parts: ["stream-1", "prompt-1"],
      }),
    );
  });
});
