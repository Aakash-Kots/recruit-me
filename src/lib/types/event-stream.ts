import type { ZodType } from "zod/v4";
import type {
  EventStreamClientEventKind,
  EventStreamReadOutcomeKind,
} from "@/lib/enums/event-stream";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One decoded `event:`/`data:` pair, before its payload is validated. */
export type EventStreamFrame = {
  event: string;
  data: string;
};

/** The frames a parser run completed, plus the tail that is still arriving. */
export type EventStreamParse = {
  frames: EventStreamFrame[];
  /** Fed back in with the next chunk; a frame can straddle any chunk boundary. */
  remainder: string;
};

// Generic over the event name so callers pass an enum member rather than a
// string, which is what keeps domain event names out of magic-string territory.
/** One typed message a stream generator yields. */
export type EventStreamMessage<TEvent extends string, TData> = {
  event: TEvent;
  data: TData;
};

/** One frame as a subscriber sees it: a payload, a failure, or the end. */
export type EventStreamClientEvent<TData> =
  | {
      kind: EventStreamClientEventKind.Message;
      event: string;
      data: TData;
    }
  | {
      kind: EventStreamClientEventKind.Failed;
      message: string;
    }
  | {
      kind: EventStreamClientEventKind.Completed;
    };

/** Where to read a stream from, how to validate it, and who hears each message. */
export type ReadEventStreamInput<TData> = {
  url: string;
  /** Sent alongside `Accept: text/event-stream`, such as an `Authorization` header. */
  headers?: Record<string, string>;
  schema: ZodType<TData>;
  /** Aborting ends the read with an `Aborted` outcome, never a failure. */
  signal: AbortSignal;
  /** Called for every validated payload; lifecycle frames end the read instead. */
  onMessage: (message: EventStreamMessage<string, TData>) => void;
};

/** How a stream read ended: cleanly, with a failure, or because the caller aborted. */
export type EventStreamReadOutcome =
  | {
      kind: EventStreamReadOutcomeKind.Completed;
    }
  | {
      kind: EventStreamReadOutcomeKind.Failed;
      message: string;
      /** The HTTP status when the stream could not be opened, else null. */
      status: number | null;
    }
  | {
      kind: EventStreamReadOutcomeKind.Aborted;
    };
