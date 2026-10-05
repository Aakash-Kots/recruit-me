import { describe, expect, test } from "vitest";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toStreamInputDigest } from "@/lib/helpers/session-record/to-stream-input-digest";
import { atOffset } from "../capture-projector/_capture-fixtures";
import {
  TEST_STREAM_ID,
  toSessionRecordInputs,
} from "./_session-record-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("freezeSessionRecord", () => {
  test("orders every part by start, then id, whatever order it loaded in", async () => {
    const inputs = await toSessionRecordInputs();
    const record = await freezeSessionRecord(inputs);

    const turnStarts = record.turns.map(({ startedAt }) => startedAt);
    expect(turnStarts).toEqual(turnStarts.toSorted());
    expect(record.turns).toHaveLength(inputs.rows.turns.length);
    expect(record.mediaCoverage.map(({ id }) => id)).toEqual([
      "coverage-a",
      "coverage-b",
    ]);
  });

  test("sorts a row with no start last, even when its id sorts first", async () => {
    const inputs = await toSessionRecordInputs();
    const [firstChange] = inputs.rows.codeChanges;
    if (firstChange === undefined) throw new Error("No code change to copy");
    const record = await freezeSessionRecord({
      ...inputs,
      rows: {
        ...inputs.rows,
        codeChanges: [
          {
            ...firstChange,
            id: "0-no-start",
            proposedAt: null,
            resolvedAt: null,
          },
          ...inputs.rows.codeChanges,
        ],
      },
    });

    expect(record.codeChanges.at(-1)?.id).toBe("0-no-start");
  });

  test("stores every date as an ISO string", async () => {
    const record = await freezeSessionRecord(await toSessionRecordInputs());

    expect(record.meta.startedAt).toBe(atOffset(0).toISOString());
    expect(record.meta.milestones[0]?.at).toBe(atOffset(0).toISOString());
    expect(record.recording.takes[0]?.startedAt).toBe(
      atOffset(0).toISOString(),
    );
    expect(record.mediaCoverage[0]?.endedAt).toBe(
      atOffset(20_000).toISOString(),
    );
    expect(JSON.parse(JSON.stringify(record))).toEqual(record);
  });

  test("names each stream's sources and digests its projected events", async () => {
    const inputs = await toSessionRecordInputs();
    const record = await freezeSessionRecord(inputs);

    expect(record.sources.streams).toEqual([
      {
        streamId: TEST_STREAM_ID,
        source: "agent_hooks",
        provider: "claude_code",
        sourceKey: "session-1",
        capabilities: ["prompts", "edits"],
        eventCount: 3,
        projectedEventCount: 2,
        inputDigest: await toStreamInputDigest({
          events: inputs.events,
          projectedEventCount: 2,
        }),
      },
    ]);
    expect(record.sources.recordingSegments).toEqual({ projected: 2, live: 2 });
    expect(record.sources.commits).toEqual({ projected: 0, live: 0 });
  });
});
