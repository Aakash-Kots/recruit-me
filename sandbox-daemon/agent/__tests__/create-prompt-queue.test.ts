import { describe, expect, test } from "bun:test";
import { createPromptQueue } from "../create-prompt-queue.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function drain<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const value of iterable) out.push(value);
  return out;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createPromptQueue", () => {
  test("yields values pushed before iteration in order, then ends on close", async () => {
    const queue = createPromptQueue<number>();
    queue.push(1);
    queue.push(2);
    queue.close();
    expect(await drain(queue.iterable)).toEqual([1, 2]);
  });

  test("resolves a parked consumer when a value arrives later", async () => {
    const queue = createPromptQueue<string>();
    const iterator = queue.iterable[Symbol.asyncIterator]();
    const pending = iterator.next();
    queue.push("late");
    expect(await pending).toEqual({ value: "late", done: false });
  });

  test("ends a parked consumer when closed with no value", async () => {
    const queue = createPromptQueue<string>();
    const iterator = queue.iterable[Symbol.asyncIterator]();
    const pending = iterator.next();
    queue.close();
    expect(await pending).toEqual({ value: undefined, done: true });
  });

  test("ignores pushes after close", async () => {
    const queue = createPromptQueue<number>();
    queue.push(1);
    queue.close();
    queue.push(2);
    expect(await drain(queue.iterable)).toEqual([1]);
  });

  test("is idempotent on repeated close", async () => {
    const queue = createPromptQueue<number>();
    queue.close();
    queue.close();
    expect(await drain(queue.iterable)).toEqual([]);
  });
});
