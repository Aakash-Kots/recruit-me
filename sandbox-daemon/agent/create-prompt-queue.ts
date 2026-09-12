// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A hand-fed async iterable: push values in, close to end it, iterate once. */
export type PromptQueue<T> = {
  /** Consumed exactly once, for the lifetime of the query it feeds. */
  iterable: AsyncIterable<T>;
  push: (value: T) => void;
  close: () => void;
};

// /////////////////////////////////////////////
/* Queue */
// /////////////////////////////////////////////

// The SDK's streaming-input mode reads one open `AsyncIterable`; a session sends
// by pushing onto it and ends the conversation by closing it, so the queue is
// the boundary between the supervisor's turns and the provider's process.
/** Create a single-consumer async iterable driven by push/close from outside it. */
export function createPromptQueue<T>(): PromptQueue<T> {
  const buffered: T[] = [];
  let waiting: ((result: IteratorResult<T>) => void) | null = null;
  let closed = false;

  return {
    iterable: {
      [Symbol.asyncIterator]() {
        return {
          next(): Promise<IteratorResult<T>> {
            if (buffered.length > 0) {
              const [value] = buffered.splice(0, 1) as [T];
              return Promise.resolve({ value, done: false });
            }
            if (closed) {
              return Promise.resolve({ value: undefined, done: true });
            }
            return new Promise((resolve) => {
              waiting = resolve;
            });
          },
        };
      },
    },

    // A value that lands while the consumer is parked resolves it directly; one
    // that lands between reads waits its turn in the buffer.
    push: (value) => {
      if (closed) return;
      if (waiting !== null) {
        const resolve = waiting;
        waiting = null;
        resolve({ value, done: false });
        return;
      }
      buffered.push(value);
    },

    close: () => {
      if (closed) return;
      closed = true;
      if (waiting !== null) {
        const resolve = waiting;
        waiting = null;
        resolve({ value: undefined, done: true });
      }
    },
  };
}
