import { describe, expect, test } from "vitest";
import { CaptureQueryCursorInvalidError } from "@/lib/errors/capture";
import {
  compareCaptureQueryPositions,
  parseCaptureQueryCursor,
  toCaptureQueryCursor,
} from "@/lib/helpers/capture-query/capture-query-cursor";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("capture query cursors", () => {
  test("a position round-trips, an id with dots included", () => {
    const position = { atMs: 1_700_000_000_000, rank: 4, id: "a.b.c" };

    expect(parseCaptureQueryCursor(toCaptureQueryCursor(position))).toEqual(
      position,
    );
  });

  test("a cursor this API didn't write throws", () => {
    for (const cursor of ["", "abc", "1.2", "x.2.id", "1.-2.id"]) {
      expect(() => parseCaptureQueryCursor(cursor)).toThrow(
        CaptureQueryCursorInvalidError,
      );
    }
  });

  test("positions order by time, then rank, then id", () => {
    const positions = [
      { atMs: 2, rank: 0, id: "a" },
      { atMs: 1, rank: 5, id: "b" },
      { atMs: 1, rank: 5, id: "a" },
      { atMs: 1, rank: 2, id: "z" },
    ];

    expect(positions.toSorted(compareCaptureQueryPositions)).toEqual([
      { atMs: 1, rank: 2, id: "z" },
      { atMs: 1, rank: 5, id: "a" },
      { atMs: 1, rank: 5, id: "b" },
      { atMs: 2, rank: 0, id: "a" },
    ]);
  });
});
