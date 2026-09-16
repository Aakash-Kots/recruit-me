import { describe, expect, test } from "vitest";
import {
  TypewriterDirection,
  TypewriterLinesDispatchKind,
} from "@/lib/enums/typewriter";
import { reduceTypewriterLines } from "@/lib/helpers/common/reduce-typewriter-lines";
import type { TypewriterLinesState } from "@/lib/types/typewriter";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LINE_COUNT = 3;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildState(overrides: Partial<TypewriterLinesState>): TypewriterLinesState {
  return {
    lineIndex: 0,
    direction: TypewriterDirection.Typing,
    isHolding: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceTypewriterLines", () => {
  test("a line that finishes typing holds on screen", () => {
    expect(
      reduceTypewriterLines(buildState({}), {
        kind: TypewriterLinesDispatchKind.FinishLine,
        lineIndex: 0,
        direction: TypewriterDirection.Typing,
        lineCount: LINE_COUNT,
      }),
    ).toEqual(buildState({ isHolding: true }));
  });

  test("the hold running out starts the erase", () => {
    expect(
      reduceTypewriterLines(buildState({ isHolding: true }), {
        kind: TypewriterLinesDispatchKind.StartErasing,
      }),
    ).toEqual(buildState({ direction: TypewriterDirection.Erasing }));
  });

  test("erasing cannot start before the line has finished typing", () => {
    const typing = buildState({});

    expect(
      reduceTypewriterLines(typing, {
        kind: TypewriterLinesDispatchKind.StartErasing,
      }),
    ).toBe(typing);
  });

  test("a line that finishes erasing hands over to the next line, typing", () => {
    expect(
      reduceTypewriterLines(
        buildState({ lineIndex: 1, direction: TypewriterDirection.Erasing }),
        {
          kind: TypewriterLinesDispatchKind.FinishLine,
          lineIndex: 1,
          direction: TypewriterDirection.Erasing,
          lineCount: LINE_COUNT,
        },
      ),
    ).toEqual(buildState({ lineIndex: 2 }));
  });

  test("the last line wraps round to the first", () => {
    expect(
      reduceTypewriterLines(
        buildState({ lineIndex: 2, direction: TypewriterDirection.Erasing }),
        {
          kind: TypewriterLinesDispatchKind.FinishLine,
          lineIndex: 2,
          direction: TypewriterDirection.Erasing,
          lineCount: LINE_COUNT,
        },
      ).lineIndex,
    ).toBe(0);
  });

  // StrictMode fires the completion effect twice; the second must not skip a line.
  test("a repeated erase-finished for a line already left behind is ignored", () => {
    const nextLine = buildState({ lineIndex: 2 });

    expect(
      reduceTypewriterLines(nextLine, {
        kind: TypewriterLinesDispatchKind.FinishLine,
        lineIndex: 1,
        direction: TypewriterDirection.Erasing,
        lineCount: LINE_COUNT,
      }),
    ).toBe(nextLine);
  });

  test("a repeated typing-finished while already holding is ignored", () => {
    const holding = buildState({ isHolding: true });

    expect(
      reduceTypewriterLines(holding, {
        kind: TypewriterLinesDispatchKind.FinishLine,
        lineIndex: 0,
        direction: TypewriterDirection.Typing,
        lineCount: LINE_COUNT,
      }),
    ).toBe(holding);
  });
});
