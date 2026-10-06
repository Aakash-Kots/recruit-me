import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { createSignalCoalescer } from "@/lib/helpers/assessment-activity/create-signal-coalescer";
import type { SignalCoalescer } from "@/lib/types/assessment-activity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeTimers = {
  setTimer: (callback: () => void, delayMs: number) => unknown;
  clearTimer: (timer: unknown) => void;
  /** Fire the one pending timer, as if its window had elapsed. */
  elapse: () => void;
  pendingCount: () => number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WINDOW_MS = 2_000;
const { Github, Harness } = AssessmentActivitySignalSource;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function createFakeTimers(): FakeTimers {
  let pending = new Map<number, () => void>();
  let nextId = 0;

  return {
    setTimer: (callback) => {
      nextId += 1;
      pending = new Map([...pending, [nextId, callback]]);
      return nextId;
    },
    clearTimer: (timer) => {
      pending = new Map([...pending].filter(([id]) => id !== timer));
    },
    elapse: () => {
      const [entry] = [...pending];
      if (entry === undefined) return;
      pending = new Map([...pending].filter(([id]) => id !== entry[0]));
      entry[1]();
    },
    pendingCount: () => pending.size,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createSignalCoalescer", () => {
  let timers: FakeTimers;
  let onFlush: ReturnType<typeof vi.fn>;
  let coalescer: SignalCoalescer;

  beforeEach(() => {
    timers = createFakeTimers();
    onFlush = vi.fn();
    coalescer = createSignalCoalescer({
      windowMs: WINDOW_MS,
      onFlush,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
  });

  test("sends the first signal at once", () => {
    coalescer.push(Harness);

    expect(onFlush).toHaveBeenCalledExactlyOnceWith([Harness]);
  });

  test("merges signals inside the window into one trailing flush of every source", () => {
    coalescer.push(Harness);
    coalescer.push(Harness);
    coalescer.push(Github);
    coalescer.push(Harness);
    timers.elapse();

    expect(onFlush.mock.calls).toEqual([[[Harness]], [[Harness, Github]]]);
  });

  test("goes idle after a quiet window", () => {
    coalescer.push(Github);
    timers.elapse();

    expect(onFlush).toHaveBeenCalledOnce();
    expect(timers.pendingCount()).toBe(0);

    coalescer.push(Harness);
    expect(onFlush).toHaveBeenLastCalledWith([Harness]);
  });

  test("a trailing flush opens a fresh window", () => {
    coalescer.push(Harness);
    coalescer.push(Harness);
    timers.elapse();
    coalescer.push(Github);

    expect(onFlush).toHaveBeenCalledTimes(2);
    timers.elapse();
    expect(onFlush).toHaveBeenLastCalledWith([Github]);
  });

  test("sends at most two flushes for a burst of fifty", () => {
    for (let index = 0; index < 50; index += 1) coalescer.push(Harness);
    timers.elapse();
    timers.elapse();

    expect(onFlush).toHaveBeenCalledTimes(2);
  });

  test("dispose drops the pending trailing flush", () => {
    coalescer.push(Harness);
    coalescer.push(Github);
    coalescer.dispose();
    timers.elapse();

    expect(onFlush).toHaveBeenCalledOnce();
    expect(timers.pendingCount()).toBe(0);
  });
});
