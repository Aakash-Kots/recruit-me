import { describe, expect, test } from "vitest";
import { SessionRecordUnreadableError } from "@/lib/errors/session-record";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import { sortById, toSessionRecordInputs } from "./_session-record-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toSessionRecord", () => {
  test("revives a frozen record into the rows it was frozen from", async () => {
    const inputs = await toSessionRecordInputs();
    // Through JSON, as the jsonb column hands it back.
    const stored = JSON.parse(
      JSON.stringify(await freezeSessionRecord(inputs)),
    );
    const record = toSessionRecord(stored);

    expect(sortById(record.sessions)).toEqual(sortById(inputs.rows.sessions));
    expect(sortById(record.turns)).toEqual(sortById(inputs.rows.turns));
    expect(sortById(record.spans)).toEqual(sortById(inputs.rows.spans));
    expect(sortById(record.codeChanges)).toEqual(
      sortById(inputs.rows.codeChanges),
    );
    expect(sortById(record.commits)).toEqual(sortById(inputs.rows.commits));
    expect(sortById(record.mediaCoverage)).toEqual(
      sortById(inputs.rows.mediaCoverage),
    );
    expect(sortById(record.humanActions)).toEqual(
      sortById(inputs.rows.humanActions),
    );
    expect(record.meta).toEqual(inputs.meta);
    expect(record.recording).toEqual(inputs.recording);
    expect(record.turns[0]?.startedAt).toBeInstanceOf(Date);
  });

  test("throws on an enum value this build no longer knows", async () => {
    const stored = await freezeSessionRecord(await toSessionRecordInputs());
    const [firstTurn, ...otherTurns] = stored.turns;
    if (firstTurn === undefined) throw new Error("No turn to corrupt");
    const corrupted = JSON.parse(
      JSON.stringify({
        ...stored,
        turns: [{ ...firstTurn, outcome: "vanished" }, ...otherTurns],
      }),
    );

    expect(() => toSessionRecord(corrupted)).toThrow(
      SessionRecordUnreadableError,
    );
  });
});
